package `in`.sunshineeldercare.member.data.model

import kotlinx.serialization.Serializable

@Serializable
data class SubmitReviewRequest(
    val rating: Int,
    val category: String,
    val message: String
)

@Serializable
data class MemberReviewDto(
    val id: String = "",
    val category: String = "GENERAL",
    val rating: Int = 5,
    val message: String = "",
    val status: String = "SUBMITTED",
    val isPublishedOnWebsite: Boolean = false,
    val createdAt: String = ""
)

@Serializable
data class SubmitReviewResponse(
    val success: Boolean = false,
    val message: String? = null,
    val error: String? = null,
    val review: MemberReviewDto? = null
)

@Serializable
data class MemberReviewsResponse(
    val success: Boolean = false,
    val error: String? = null,
    val reviews: List<MemberReviewDto> = emptyList()
)
