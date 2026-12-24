package `in`.sunshineeldercare.member.data.model

import kotlinx.serialization.Serializable

@Serializable
data class SubmitOutOfStationRequest(
    val departureDate: String,
    val returnDate: String,
    val note: String? = null
)

@Serializable
data class OutOfStationRequestDto(
    val id: String = "",
    val requestNumber: String = "",
    val requestedDepartureDate: String = "",
    val requestedReturnDate: String = "",
    val approvedDepartureDate: String? = null,
    val approvedReturnDate: String? = null,
    val requestedPauseDays: Int = 0,
    val approvedPauseDays: Int? = null,
    val memberRemarks: String? = null,
    val adminRemarks: String? = null,
    val rejectionReason: String? = null,
    val status: String = "PENDING_APPROVAL",
    val createdAt: String = ""
)

@Serializable
data class OutOfStationStateResponse(
    val success: Boolean = false,
    val error: String? = null,
    val requests: List<OutOfStationRequestDto> = emptyList()
)

@Serializable
data class SubmitOutOfStationResponse(
    val success: Boolean = false,
    val error: String? = null,
    val request: OutOfStationRequestDto? = null
)
