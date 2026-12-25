package `in`.sunshineeldercare.member.ui.screens.care

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import `in`.sunshineeldercare.member.data.model.AssignedVisitDto
import `in`.sunshineeldercare.member.data.model.DashboardResponse
import `in`.sunshineeldercare.member.data.repository.LiveRefreshManager
import `in`.sunshineeldercare.member.data.repository.MemberRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CareUiState(
    val isLoading: Boolean = false,
    val data: DashboardResponse? = null,
    val error: String? = null,
    val activeReviewVisit: AssignedVisitDto? = null,
    val isSubmittingAccountability: Boolean = false,
    val accountabilityError: String? = null,
    val accountabilitySuccessMessage: String? = null
)

class CareViewModel(
    private val liveRefreshManager: LiveRefreshManager = LiveRefreshManager,
    private val memberRepository: MemberRepository = MemberRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        CareUiState(
            isLoading = liveRefreshManager.dashboardFlow.value == null,
            data = liveRefreshManager.dashboardFlow.value
        )
    )
    val uiState: StateFlow<CareUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            liveRefreshManager.dashboardFlow.collect { freshData ->
                if (freshData != null) {
                    _uiState.update {
                        it.copy(isLoading = false, data = freshData, error = null)
                    }
                }
            }
        }

        if (liveRefreshManager.dashboardFlow.value == null) {
            loadCareData()
        }
    }

    fun loadCareData() {
        _uiState.update { it.copy(isLoading = it.data == null, error = null) }
        liveRefreshManager.refreshNow(isSilent = _uiState.value.data != null)
    }

    fun openVisitAccountabilityDialog(visit: AssignedVisitDto) {
        _uiState.update {
            it.copy(
                activeReviewVisit = visit,
                accountabilityError = null,
                accountabilitySuccessMessage = null
            )
        }
    }

    fun dismissVisitAccountabilityDialog() {
        _uiState.update {
            it.copy(
                activeReviewVisit = null,
                accountabilityError = null
            )
        }
    }

    fun clearAccountabilitySuccess() {
        _uiState.update { it.copy(accountabilitySuccessMessage = null) }
    }

    fun submitVisitAccountability(
        visitId: String,
        memberWorkSummary: String,
        cashGivenToStaff: Double,
        cashReturnedByStaff: Double,
        memberCashNote: String?,
        staffRating: Int,
        staffReviewText: String?
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingAccountability = true, accountabilityError = null) }
            val result = memberRepository.submitVisitAccountability(
                visitId = visitId,
                memberWorkSummary = memberWorkSummary,
                cashGivenToStaff = cashGivenToStaff,
                cashReturnedByStaff = cashReturnedByStaff,
                memberCashNote = memberCashNote,
                staffRating = staffRating,
                staffReviewText = staffReviewText
            )
            result.onSuccess {
                _uiState.update {
                    it.copy(
                        activeReviewVisit = null,
                        isSubmittingAccountability = false,
                        accountabilityError = null,
                        accountabilitySuccessMessage = "Work log, cashflow & staff review saved."
                    )
                }
                liveRefreshManager.refreshNow(isSilent = true)
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSubmittingAccountability = false,
                        accountabilityError = err.message ?: "Unable to save visit review."
                    )
                }
            }
        }
    }
}
