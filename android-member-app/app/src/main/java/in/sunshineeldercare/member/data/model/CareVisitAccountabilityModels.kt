package `in`.sunshineeldercare.member.data.model

import kotlinx.serialization.Serializable

@Serializable
data class SubmitVisitAccountabilityRequest(
    val memberWorkSummary: String,
    val cashGivenToStaff: Double,
    val cashReturnedByStaff: Double,
    val memberCashNote: String? = null,
    val staffRating: Int,
    val staffReviewText: String? = null
)

@Serializable
data class SubmitVisitAccountabilityResponse(
    val success: Boolean = false,
    val message: String? = null,
    val error: String? = null,
    val visit: AssignedVisitDto? = null
)
