package `in`.sunshineeldercare.member.data.repository

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.work.*
import `in`.sunshineeldercare.member.data.api.ApiClient
import `in`.sunshineeldercare.member.data.model.EmergencyIncidentSummaryDto
import `in`.sunshineeldercare.member.data.model.SosTriggerRequest
import `in`.sunshineeldercare.member.data.model.TelemetryRequest
import `in`.sunshineeldercare.member.data.security.SecureSessionManager
import `in`.sunshineeldercare.member.service.EmergencyLocationService
import `in`.sunshineeldercare.member.service.SosDeliveryWorker
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlin.math.min

@Serializable
enum class SosDeliveryStatus {
    IDLE,
    QUEUED,
    SENDING,
    DELIVERED,
    PENDING_RETRY,
    FAILED
}

@Serializable
data class SosOutboxItem(
    val requestId: String = UUID.randomUUID().toString(),
    val timestamp: Long = System.currentTimeMillis(),
    val memberId: String? = null,
    val callerName: String? = null,
    val callerPhone: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val accuracy: Float? = null,
    val status: SosDeliveryStatus = SosDeliveryStatus.QUEUED,
    val incidentId: String? = null,
    val incidentNumber: String? = null,
    val retryCount: Int = 0,
    val lastAttempt: Long = 0L,
    val failureReason: String? = null
)

data class SosUiAlert(
    val requestId: String,
    val title: String,
    val message: String,
    val errorDetail: String? = null
)

object SosOutboxManager {

    private const val TAG = "SosOutboxManager"
    private const val OUTBOX_FILENAME = "active_sos.json"
    private const val OUTBOX_DIR = "sos_outbox"

    const val SOS_HTTP_TIMEOUT_MS = 4000L
    const val SOS_MAX_FAST_RETRIES = 2
    const val SOS_TOTAL_FAILSAFE_MS = 8500L

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        encodeDefaults = true
    }

    private val managerScope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private var activeRetryJob: Job? = null

    private val _currentSos = MutableStateFlow<SosOutboxItem?>(null)
    val currentSos: StateFlow<SosOutboxItem?> = _currentSos.asStateFlow()

    // Confirmed active emergency incident from server, restored strictly as background status
    private val _serverActiveIncident = MutableStateFlow<EmergencyIncidentSummaryDto?>(null)
    val serverActiveIncident: StateFlow<EmergencyIncidentSummaryDto?> = _serverActiveIncident.asStateFlow()

    // Fail-safe alert displayed if SOS dispatch fails within ~8s so user can immediately tap to call 033-40585515
    private val _sosFailureAlert = MutableStateFlow<SosUiAlert?>(null)
    val sosFailureAlert: StateFlow<SosUiAlert?> = _sosFailureAlert.asStateFlow()

    private var appContext: Context? = null

    fun init(context: Context) {
        appContext = context.applicationContext
        // Strictly ensure UI starts in normal idle state on app launch.
        _currentSos.value = null
        _serverActiveIncident.value = null
        _sosFailureAlert.value = null
        purgeStaleOutboxOnStartup()
    }

    fun clearSosFailureAlert() {
        _sosFailureAlert.value = null
    }

    /**
     * Retrieves current SOS item, reloading from disk if null without mutating UI state.
     */
    fun getOrLoadCurrentSos(context: Context? = null): SosOutboxItem? {
        val inMemory = _currentSos.value
        if (inMemory != null) return inMemory

        val ctx = context?.applicationContext ?: appContext
        if (ctx != null && appContext == null) {
            appContext = ctx
        }
        return loadPersistedOutbox()
    }

    /**
     * Purges stale, failed, or interrupted SOS requests on startup so the app is never stuck in retry state.
     * Restores confirmed delivered incidents strictly as background status.
     */
    private fun purgeStaleOutboxOnStartup() {
        try {
            val file = getOutboxFile() ?: return
            if (file.exists()) {
                val content = file.readText()
                if (content.isNotBlank()) {
                    val item = json.decodeFromString<SosOutboxItem>(content)
                    val ageHours = (System.currentTimeMillis() - item.timestamp) / (1000 * 60 * 60)
                    // If older than 2 hours or in non-delivered state from a terminated session, purge it
                    if (ageHours >= 2 || item.status == SosDeliveryStatus.FAILED || item.status == SosDeliveryStatus.SENDING || item.status == SosDeliveryStatus.PENDING_RETRY) {
                        Log.i(TAG, "Purging stale unconfirmed outbox on startup: status=${item.status}, age=${ageHours}h")
                        file.delete()
                    } else if (item.status == SosDeliveryStatus.DELIVERED && !item.incidentNumber.isNullOrBlank()) {
                        // Restore confirmed incident strictly as background status (does NOT activate SOS button)
                        Log.i(TAG, "Restoring confirmed incident #${item.incidentNumber} as background status.")
                        _serverActiveIncident.value = EmergencyIncidentSummaryDto(
                            id = item.incidentId ?: item.requestId,
                            incidentNumber = item.incidentNumber ?: "Active Incident",
                            status = "ACKNOWLEDGED",
                            classification = "CODE_RED",
                            triggeredAt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US).format(java.util.Date(item.timestamp))
                        )
                    }
                }
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error cleaning outbox on startup", e)
        }
    }

    /**
     * Checks if there is currently an active or pending emergency.
     * Used by AppUpdateManager to ensure updates NEVER interrupt an emergency.
     */
    fun hasActiveOrPendingEmergency(): Boolean {
        if (_currentSos.value?.status == SosDeliveryStatus.SENDING) return true
        if (_serverActiveIncident.value != null) return true
        return false
    }

    /**
     * Zero-latency SOS dispatch:
     * 1. Never waits or blocks on GPS acquisition before dispatching HTTP POST.
     * 2. Uses cached coordinates instantly if present (or null) and updates telemetry asynchronously after confirmation.
     * 3. Strictly capped at 4s per HTTP attempt with max 2 fast retries (~8.5s fail-safe ceiling) and guaranteed try/finally cleanup.
     */
    fun triggerSosImmediate(
        context: Context,
        onImmediateResult: ((Boolean, String?) -> Unit)? = null
    ) {
        val ctx = appContext ?: context.applicationContext
        _sosFailureAlert.value = null

        val existing = _currentSos.value
        if (existing != null && existing.status == SosDeliveryStatus.SENDING) {
            val ageMs = System.currentTimeMillis() - existing.timestamp
            if (ageMs < SOS_TOTAL_FAILSAFE_MS && activeRetryJob?.isActive == true) {
                Log.i(TAG, "SOS dispatch already in-flight (${existing.requestId}, age=${ageMs}ms); avoiding duplicate concurrent trigger.")
                onImmediateResult?.invoke(false, null)
                return
            }
            // Stale stuck SENDING state — cancel cleanly and proceed immediately
            activeRetryJob?.cancel()
            activeRetryJob = null
        }

        // Synchronous, non-blocking read of already-cached OS coordinates (0ms delay)
        val cachedLoc = getInstantCachedLocation(ctx)
        val memberId = SecureSessionManager.getMemberId()
        val callerName = SecureSessionManager.getMemberName()
        val callerPhone = SecureSessionManager.getMemberPhone()
            ?: SecureSessionManager.getCachedProfile()?.phone?.ifBlank { null }

        val item = SosOutboxItem(
            requestId = UUID.randomUUID().toString(),
            timestamp = System.currentTimeMillis(),
            memberId = memberId,
            callerName = callerName,
            callerPhone = callerPhone,
            latitude = cachedLoc?.latitude,
            longitude = cachedLoc?.longitude,
            accuracy = cachedLoc?.accuracy,
            status = SosDeliveryStatus.SENDING,
            retryCount = 0
        )

        _currentSos.value = item
        managerScope.launch {
            persistOutboxItem(item)
        }

        startFastSosDispatch(ctx, item, onImmediateResult)
    }

    /**
     * Retries immediately using the same idempotent flow.
     */
    fun retryNow(
        context: Context,
        onImmediateResult: ((Boolean, String?) -> Unit)? = null
    ) {
        triggerSosImmediate(context, onImmediateResult)
    }

    /**
     * Bounded, deterministic SOS dispatch loop:
     * - 1 initial attempt + max 2 fast retries (3 total attempts)
     * - 4-second HTTP timeout per attempt
     * - 8.5-second total fail-safe wall-clock ceiling
     * - Guaranteed try/finally exit from SENDING state into either confirmed ActiveIncident or Fail-Safe Alert + 1-tap dial
     */
    private fun startFastSosDispatch(
        context: Context,
        initialItem: SosOutboxItem,
        onImmediateResult: ((Boolean, String?) -> Unit)? = null
    ) {
        activeRetryJob?.cancel()
        activeRetryJob = managerScope.launch {
            var delivered = false
            var lastErrorMsg: String? = null
            val startedAtMs = System.currentTimeMillis()
            var current = initialItem

            try {
                for (attempt in 0..SOS_MAX_FAST_RETRIES) {
                    if (_currentSos.value == null && _serverActiveIncident.value != null) {
                        delivered = true
                        break
                    }

                    val elapsedMs = System.currentTimeMillis() - startedAtMs
                    if (attempt > 0 && elapsedMs >= SOS_TOTAL_FAILSAFE_MS) {
                        Log.w(TAG, "Fail-safe ceiling (${SOS_TOTAL_FAILSAFE_MS}ms) reached; exiting fast retry loop.")
                        break
                    }

                    if (attempt > 0) {
                        delay(250L)
                    }

                    val remainingBudgetMs = (SOS_TOTAL_FAILSAFE_MS - (System.currentTimeMillis() - startedAtMs))
                        .coerceIn(1000L, SOS_HTTP_TIMEOUT_MS)

                    val (success, errorMsg) = executeDeliveryNetworkCall(
                        context = context,
                        item = current,
                        timeoutMs = min(SOS_HTTP_TIMEOUT_MS, remainingBudgetMs)
                    )

                    if (success) {
                        delivered = true
                        lastErrorMsg = null
                        Log.i(TAG, "SOS delivery succeeded cleanly on fast attempt #$attempt")
                        break
                    } else {
                        lastErrorMsg = errorMsg
                        current = current.copy(
                            retryCount = attempt + 1,
                            lastAttempt = System.currentTimeMillis(),
                            failureReason = errorMsg
                        )
                        Log.w(TAG, "SOS attempt #$attempt failed: $errorMsg")
                    }
                }
            } catch (e: CancellationException) {
                Log.i(TAG, "SOS dispatch job cancelled cleanly.")
            } catch (e: Throwable) {
                lastErrorMsg = e.message ?: "Unable to connect to Sunshine Emergency Command Center."
                Log.e(TAG, "Unexpected error during SOS dispatch", e)
            } finally {
                // Guaranteed resolution: NEVER stay stuck in SENDING state
                if (!delivered && _currentSos.value?.requestId == initialItem.requestId) {
                    val reason = lastErrorMsg ?: "No internet connection or command center unreachable."
                    val failedItem = current.copy(
                        status = SosDeliveryStatus.FAILED,
                        failureReason = reason
                    )
                    persistOutboxItem(failedItem)
                    _currentSos.value = null
                    _sosFailureAlert.value = SosUiAlert(
                        requestId = initialItem.requestId,
                        title = "Emergency Connection Interrupted",
                        message = "We couldn't confirm your online SOS within 8 seconds. Please tap below to call our 24/7 Emergency Helpline immediately or retry.",
                        errorDetail = reason
                    )
                    // Clear persisted failed entry asynchronously on next cycle so cold start stays clean
                    try { getOutboxFile()?.delete() } catch (_: Exception) {}
                } else if (delivered && _currentSos.value?.requestId == initialItem.requestId) {
                    _currentSos.value = null
                }

                withContext(NonCancellable + Dispatchers.Main) {
                    onImmediateResult?.invoke(delivered, lastErrorMsg)
                }
            }
        }
    }

    /**
     * Watchdog fail-safe callable from Compose UI if SENDING ever persists beyond expected bounds.
     */
    fun abortStalledSendingIfNeeded() {
        val current = _currentSos.value ?: return
        if (current.status == SosDeliveryStatus.SENDING || current.status == SosDeliveryStatus.QUEUED) {
            Log.w(TAG, "UI watchdog aborted stalled SENDING SOS (${current.requestId}). Presenting 1-tap dial fallback.")
            activeRetryJob?.cancel()
            activeRetryJob = null
            _currentSos.value = null
            _sosFailureAlert.value = SosUiAlert(
                requestId = current.requestId,
                title = "Direct Emergency Call Recommended",
                message = "Automatic network dispatch timed out. Tap below to call 033-40585515 immediately.",
                errorDetail = current.failureReason ?: "Request timed out"
            )
            try { getOutboxFile()?.delete() } catch (_: Exception) {}
        }
    }

    /**
     * Reconciles active emergency state when server dashboard or API returns an ongoing incident.
     * Clears any in-flight local SENDING state if the server has already confirmed the emergency.
     */
    fun reconcileWithServerIncident(incident: EmergencyIncidentSummaryDto) {
        val activeStatuses = listOf("TRIGGERED", "ACKNOWLEDGED", "DISPATCHED", "RESPONDER_ON_SCENE")
        if (incident.status !in activeStatuses) {
            _serverActiveIncident.value = null
            return
        }

        Log.i(TAG, "Reconciling server incident #${incident.incidentNumber} (${incident.status}).")
        _serverActiveIncident.value = incident

        // If the SOS button was currently spinning while waiting on a dropped/slow response, resolve it immediately
        if (_currentSos.value != null) {
            activeRetryJob?.cancel()
            activeRetryJob = null
            _currentSos.value = null
        }
        _sosFailureAlert.value = null
    }

    /**
     * Invoked when the server indicates that the active incident is resolved or cancelled.
     */
    fun onServerIncidentResolved() {
        Log.i(TAG, "Server incident is closed. Clearing background active emergency status.")
        _serverActiveIncident.value = null
        dismissCurrentEmergency()
    }

    /**
     * Executes the actual network transmission to the backend SOS endpoint.
     * Separated cleanly so Foreground Location Service errors NEVER masquerade as network failures.
     */
    suspend fun executeDeliveryNetworkCall(
        context: Context,
        item: SosOutboxItem,
        timeoutMs: Long = SOS_HTTP_TIMEOUT_MS
    ): Pair<Boolean, String?> = withContext(Dispatchers.IO) {
        try {
            val response = withTimeout(timeoutMs) {
                val memberId = item.memberId ?: SecureSessionManager.getMemberId()
                val callerName = item.callerName ?: SecureSessionManager.getMemberName()
                val callerPhone = item.callerPhone ?: SecureSessionManager.getMemberPhone()

                val request = SosTriggerRequest(
                    triggerSource = "MEMBER_APP_SOS",
                    latitude = item.latitude,
                    longitude = item.longitude,
                    accuracy = item.accuracy,
                    notes = "One-tap emergency SOS triggered by member from Sunshine Member App",
                    idempotencyKey = item.requestId,
                    memberId = memberId,
                    callerName = callerName,
                    callerPhone = callerPhone
                )

                Log.d(TAG, "Executing fast SOS call (${timeoutMs}ms timeout): key=${item.requestId}, member=$memberId")
                ApiClient.getSosServiceOrFallback().triggerSos(request)
            }

            val body = response.body()
            val isConfirmedSuccess = response.isSuccessful && body != null && (
                body.success ||
                    !body.incidentId.isNullOrBlank() ||
                    !body.incidentNumber.isNullOrBlank()
                )

            if (isConfirmedSuccess && body != null) {
                val incidentId = body.incidentId
                val incidentNumber = body.incidentNumber ?: "Active Incident"

                val deliveredItem = item.copy(
                    status = SosDeliveryStatus.DELIVERED,
                    incidentId = incidentId,
                    incidentNumber = incidentNumber,
                    lastAttempt = System.currentTimeMillis(),
                    failureReason = null
                )

                // Immediately transition UI out of SENDING BEFORE side-effects
                _currentSos.value = null
                _sosFailureAlert.value = null
                _serverActiveIncident.value = EmergencyIncidentSummaryDto(
                    id = incidentId ?: item.requestId,
                    incidentNumber = incidentNumber,
                    status = body.status ?: "TRIGGERED",
                    classification = body.classification ?: "CODE_RED",
                    triggeredAt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US).format(java.util.Date(deliveredItem.timestamp))
                )
                LiveRefreshManager.isSosActive = true

                persistOutboxItem(deliveredItem)
                cancelWorkManagerDelivery(context, item.requestId)

                // Non-fatal location telemetry & foreground service startup (NEVER reverts confirmed SOS)
                if (!incidentId.isNullOrBlank()) {
                    startLocationServiceSafely(context, incidentId, incidentNumber)
                    if (item.latitude == null) {
                        dispatchDeferredTelemetryIfAvailable(context, incidentId)
                    }
                }

                Log.i(TAG, "SOS successfully delivered and acknowledged: $incidentNumber")
                Pair(true, null)
            } else {
                val err = body?.error ?: "Server returned HTTP ${response.code()}"
                Log.w(TAG, "SOS delivery server rejected: $err")
                Pair(false, err)
            }
        } catch (e: TimeoutCancellationException) {
            Log.w(TAG, "SOS network call timed out after ${timeoutMs}ms")
            Pair(false, "Connection timed out after ${timeoutMs / 1000}s.")
        } catch (e: Exception) {
            Log.e(TAG, "Network exception during SOS delivery", e)
            Pair(false, e.message ?: "No internet connection or network error.")
        }
    }

    private fun startLocationServiceSafely(context: Context, incidentId: String, incidentNumber: String) {
        try {
            val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (hasFine || hasCoarse) {
                EmergencyLocationService.start(context, incidentId, incidentNumber)
            } else {
                Log.w(TAG, "Skipping EmergencyLocationService: location permission not granted.")
            }
        } catch (t: Throwable) {
            // Android 12+/14+ FGS security/background restrictions must never disrupt confirmed SOS UI state
            Log.w(TAG, "Non-fatal EmergencyLocationService start skipped: ${t.message}")
        }
    }

    @SuppressLint("MissingPermission")
    private fun dispatchDeferredTelemetryIfAvailable(context: Context, incidentId: String) {
        managerScope.launch {
            try {
                val loc = getInstantCachedLocation(context) ?: return@launch
                ApiClient.getSosServiceOrFallback().sendTelemetry(
                    TelemetryRequest(
                        incidentId = incidentId,
                        latitude = loc.latitude,
                        longitude = loc.longitude,
                        accuracy = loc.accuracy
                    )
                )
            } catch (_: Throwable) {}
        }
    }

    /**
     * Enqueues durable WorkManager worker with expedited execution and network constraints.
     */
    private fun scheduleWorkManagerDelivery(context: Context, requestId: String) {
        try {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()

            val workData = workDataOf("requestId" to requestId)

            val workRequest = OneTimeWorkRequestBuilder<SosDeliveryWorker>()
                .setConstraints(constraints)
                .setInputData(workData)
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .setBackoffCriteria(
                    BackoffPolicy.EXPONENTIAL,
                    5, TimeUnit.SECONDS
                )
                .addTag("sos_delivery")
                .build()

            WorkManager.getInstance(context).enqueueUniqueWork(
                "sos_delivery_$requestId",
                ExistingWorkPolicy.REPLACE,
                workRequest
            )
            Log.d(TAG, "Enqueued Expedited WorkManager task: sos_delivery_$requestId")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule WorkManager task", e)
        }
    }

    private fun cancelWorkManagerDelivery(context: Context, requestId: String) {
        try {
            WorkManager.getInstance(context).cancelUniqueWork("sos_delivery_$requestId")
        } catch (_: Exception) {}
    }

    /**
     * Reads cached last-known OS location immediately with ZERO waiting or GPS lock blocking.
     */
    @SuppressLint("MissingPermission")
    private fun getInstantCachedLocation(context: Context): Location? {
        return try {
            val hasFine = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val hasCoarse = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (!hasFine && !hasCoarse) return null

            val locManager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
            val lastGps = if (hasFine && locManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locManager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
            } else null
            val lastNet = if (locManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            } else null

            when {
                lastGps != null && (System.currentTimeMillis() - lastGps.time) < 120_000 -> lastGps
                lastNet != null -> lastNet
                else -> lastGps
            }
        } catch (e: Exception) {
            Log.w(TAG, "Instant cached location unavailable: ${e.message}")
            null
        }
    }

    private fun getOutboxFile(): File? {
        val ctx = appContext ?: return null
        val dir = File(ctx.filesDir, OUTBOX_DIR)
        if (!dir.exists()) dir.mkdirs()
        return File(dir, OUTBOX_FILENAME)
    }

    private fun loadPersistedOutbox(): SosOutboxItem? {
        return try {
            val file = getOutboxFile() ?: return null
            if (file.exists()) {
                val content = file.readText()
                if (content.isNotBlank()) {
                    val item = json.decodeFromString<SosOutboxItem>(content)
                    val ageHours = (System.currentTimeMillis() - item.timestamp) / (1000 * 60 * 60)
                    if (ageHours >= 2 || item.status == SosDeliveryStatus.FAILED) {
                        Log.i(TAG, "Persisted outbox item is stale (${ageHours}h old or failed). Purging.")
                        file.delete()
                        return null
                    }
                    val effectiveItem = if (item.status == SosDeliveryStatus.SENDING) {
                        item.copy(status = SosDeliveryStatus.PENDING_RETRY)
                    } else {
                        item
                    }
                    Log.d(TAG, "Loaded persisted SOS outbox: status=${effectiveItem.status}, incident=${effectiveItem.incidentNumber}")
                    return effectiveItem
                }
            }
            null
        } catch (e: Exception) {
            Log.e(TAG, "Failed to load persisted SOS outbox", e)
            null
        }
    }

    @Synchronized
    private fun persistOutboxItem(item: SosOutboxItem) {
        try {
            val file = getOutboxFile() ?: return
            val tempFile = File(file.parentFile, "${OUTBOX_FILENAME}.tmp")
            val content = json.encodeToString(item)
            tempFile.writeText(content)
            if (tempFile.renameTo(file)) {
                Log.d(TAG, "Persisted SOS item (${item.status}) to ${file.name}")
            } else {
                file.writeText(content)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to persist SOS outbox item", e)
        }
    }

    fun dismissCurrentEmergency() {
        val item = _currentSos.value
        val ctx = appContext
        activeRetryJob?.cancel()
        activeRetryJob = null

        if (ctx != null) {
            if (item != null) cancelWorkManagerDelivery(ctx, item.requestId)
            try {
                EmergencyLocationService.stop(ctx)
            } catch (_: Throwable) {}
        }
        LiveRefreshManager.isSosActive = false
        _currentSos.value = null
        _serverActiveIncident.value = null
        _sosFailureAlert.value = null
        try {
            getOutboxFile()?.delete()
        } catch (_: Exception) {}
    }

    fun calculateBackoffSeconds(attempt: Int): Long {
        return when (attempt) {
            1 -> 2L
            2 -> 4L
            3 -> 7L
            4 -> 10L
            else -> min(15L, (5L + attempt * 2L))
        }
    }
}
