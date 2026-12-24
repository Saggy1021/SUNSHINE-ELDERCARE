package `in`.sunshineeldercare.member.ui.screens.review

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import `in`.sunshineeldercare.member.data.model.MemberReviewDto
import `in`.sunshineeldercare.member.data.repository.MemberRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ReviewCategoryOption(
    val code: String,
    val label: String
)

val REVIEW_CATEGORIES = listOf(
    ReviewCategoryOption("SERVICE_QUALITY", "Service Quality"),
    ReviewCategoryOption("CAREGIVER", "Caregiver"),
    ReviewCategoryOption("GENERAL", "General"),
    ReviewCategoryOption("CARE_PLAN", "Care Plan"),
    ReviewCategoryOption("EMERGENCY_RESPONSE", "Emergency Response")
)

data class ReviewUiState(
    val rating: Int = 5,
    val selectedCategory: String = "SERVICE_QUALITY",
    val message: String = "",
    val isLoadingHistory: Boolean = true,
    val isSubmitting: Boolean = false,
    val reviews: List<MemberReviewDto> = emptyList(),
    val submitSuccessMessage: String? = null,
    val errorMessage: String? = null
)

class ReviewViewModel(
    private val repository: MemberRepository = MemberRepository()
) : ViewModel() {

    private val _uiState = MutableStateFlow(ReviewUiState())
    val uiState: StateFlow<ReviewUiState> = _uiState.asStateFlow()

    init {
        loadReviews()
    }

    fun onRatingSelected(rating: Int) {
        val clamped = rating.coerceIn(1, 5)
        _uiState.update { it.copy(rating = clamped, errorMessage = null, submitSuccessMessage = null) }
    }

    fun onCategorySelected(category: String) {
        _uiState.update { it.copy(selectedCategory = category, errorMessage = null, submitSuccessMessage = null) }
    }

    fun onMessageChanged(text: String) {
        _uiState.update { it.copy(message = text, errorMessage = null, submitSuccessMessage = null) }
    }

    fun clearConfirmation() {
        _uiState.update { it.copy(submitSuccessMessage = null) }
    }

    fun loadReviews() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingHistory = it.reviews.isEmpty(), errorMessage = null) }
            val res = repository.getReviews()
            res.onSuccess { list ->
                _uiState.update {
                    it.copy(
                        isLoadingHistory = false,
                        reviews = list,
                        errorMessage = null
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isLoadingHistory = false,
                        errorMessage = err.message ?: "Unable to load your previous reviews."
                    )
                }
            }
        }
    }

    fun submitReview() {
        val state = _uiState.value
        val trimmedMessage = state.message.trim()
        if (trimmedMessage.length < 3) {
            _uiState.update {
                it.copy(errorMessage = "Please share a few words about your experience before submitting.")
            }
            return
        }

        if (state.isSubmitting) return

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubmitting = true,
                    errorMessage = null,
                    submitSuccessMessage = null
                )
            }

            val result = repository.submitReview(
                rating = state.rating,
                category = state.selectedCategory,
                message = trimmedMessage
            )

            result.onSuccess { created ->
                _uiState.update { current ->
                    val updatedList = listOf(created) + current.reviews.filterNot { it.id == created.id }
                    current.copy(
                        isSubmitting = false,
                        message = "",
                        rating = 5,
                        reviews = updatedList,
                        submitSuccessMessage = "Thank you! Your ${created.rating}-star review has been shared with Sunshine Eldercare.",
                        errorMessage = null
                    )
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        errorMessage = err.message ?: "Failed to submit review. Please try again."
                    )
                }
            }
        }
    }
}
