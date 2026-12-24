package `in`.sunshineeldercare.member.ui.screens.outofstation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import `in`.sunshineeldercare.member.data.model.OutOfStationRequestDto
import `in`.sunshineeldercare.member.data.repository.MemberRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.temporal.ChronoUnit

data class OutOfStationUiState(
    val departureDate: LocalDate = LocalDate.now(),
    val returnDate: LocalDate = LocalDate.now().plusDays(1),
    val note: String = "",
    val isLoading: Boolean = true,
    val isSubmitting: Boolean = false,
    val requests: List<OutOfStationRequestDto> = emptyList(),
    val successMessage: String? = null,
    val errorMessage: String? = null
) {
    val inclusiveDays: Long
        get() = if (returnDate.isBefore(departureDate)) 0L
        else ChronoUnit.DAYS.between(departureDate, returnDate) + 1L
}

class OutOfStationViewModel(
    private val repository: MemberRepository = MemberRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(OutOfStationUiState())
    val uiState: StateFlow<OutOfStationUiState> = _uiState.asStateFlow()

    init {
        loadRequests()
    }

    fun onDepartureDateSelected(date: LocalDate) {
        _uiState.update { state ->
            val adjustedReturn = if (state.returnDate.isBefore(date)) date else state.returnDate
            state.copy(
                departureDate = date,
                returnDate = adjustedReturn,
                errorMessage = null,
                successMessage = null
            )
        }
    }

    fun onReturnDateSelected(date: LocalDate) {
        _uiState.update { state ->
            if (date.isBefore(state.departureDate)) {
                state.copy(
                    errorMessage = "Return date must be on or after your departure date."
                )
            } else {
                state.copy(
                    returnDate = date,
                    errorMessage = null,
                    successMessage = null
                )
            }
        }
    }

    fun onNoteChanged(text: String) {
        _uiState.update {
            it.copy(note = text, errorMessage = null, successMessage = null)
        }
    }

    fun loadRequests() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.requests.isEmpty(), errorMessage = null) }
            repository.getOutOfStationRequests()
                .onSuccess { list ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            requests = list,
                            errorMessage = null
                        )
                    }
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            errorMessage = err.message ?: "Unable to load Out of Station requests."
                        )
                    }
                }
        }
    }

    fun submitRequest() {
        val state = _uiState.value
        if (state.isSubmitting) return

        if (state.returnDate.isBefore(state.departureDate)) {
            _uiState.update {
                it.copy(errorMessage = "Date of Return must be on or after Date of Departure.")
            }
            return
        }

        val optionalNote = state.note.trim().ifBlank { null }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    errorMessage = null,
                    successMessage = null
                )
            }

            repository.submitOutOfStationRequest(
                departureDate = state.departureDate.toString(),
                returnDate = state.returnDate.toString(),
                note = optionalNote
            ).onSuccess { created ->
                _uiState.update { current ->
                    val updatedList = listOf(created) + current.requests.filterNot { it.id == created.id }
                    current.copy(
                        isSubmitting = false,
                        note = "",
                        requests = updatedList,
                        successMessage = "Out of Station request ${created.requestNumber} submitted for Admin approval.",
                        errorMessage = null
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        errorMessage = err.message ?: "Failed to submit Out of Station request."
                    )
                }
            }
        }
    }
}
