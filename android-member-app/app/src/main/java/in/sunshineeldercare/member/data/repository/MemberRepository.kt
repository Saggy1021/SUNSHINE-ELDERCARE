package `in`.sunshineeldercare.member.data.repository

import `in`.sunshineeldercare.member.data.api.ApiClient
import `in`.sunshineeldercare.member.data.api.ApiErrorParser
import `in`.sunshineeldercare.member.data.model.AssignedVisitDto
import `in`.sunshineeldercare.member.data.model.DashboardResponse
import `in`.sunshineeldercare.member.data.model.DocumentsResponse
import `in`.sunshineeldercare.member.data.model.MemberComplaintDto
import `in`.sunshineeldercare.member.data.model.MemberReviewDto
import `in`.sunshineeldercare.member.data.model.OutOfStationRequestDto
import `in`.sunshineeldercare.member.data.model.ProfileResponse
import `in`.sunshineeldercare.member.data.model.ProfileUpdateRequest
import `in`.sunshineeldercare.member.data.model.SubmitComplaintRequest
import `in`.sunshineeldercare.member.data.model.SubmitOutOfStationRequest
import `in`.sunshineeldercare.member.data.model.SubmitReviewRequest
import `in`.sunshineeldercare.member.data.model.SubmitVisitAccountabilityRequest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class MemberRepository {

    private val api = ApiClient.service

    suspend fun getDashboard(): Result<DashboardResponse> = withContext(Dispatchers.IO) {
        try {
            val res = api.getDashboard()
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to fetch dashboard"
                } else {
                    ApiErrorParser.parse(res, "Failed to fetch dashboard")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to load dashboard data.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun getProfile(): Result<ProfileResponse> = withContext(Dispatchers.IO) {
        try {
            val res = api.getProfile()
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to fetch profile"
                } else {
                    ApiErrorParser.parse(res, "Failed to fetch profile")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to load profile.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun updateProfile(request: ProfileUpdateRequest): Result<String> = withContext(Dispatchers.IO) {
        try {
            val res = api.updateProfile(request)
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()?.message ?: "Profile updated successfully")
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to save profile changes"
                } else {
                    ApiErrorParser.parse(res, "Failed to save profile changes")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to update profile.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun getDocuments(): Result<DocumentsResponse> = withContext(Dispatchers.IO) {
        try {
            val res = api.getDocuments()
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to load documents"
                } else {
                    ApiErrorParser.parse(res, "Failed to load documents")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to load documents.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun getComplaints(): Result<List<MemberComplaintDto>> = withContext(Dispatchers.IO) {
        try {
            val res = api.getComplaints()
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()?.complaints ?: emptyList())
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to load complaints"
                } else {
                    ApiErrorParser.parse(res, "Failed to load complaints")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to load complaints.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun submitComplaint(category: String, subject: String, description: String): Result<MemberComplaintDto> = withContext(Dispatchers.IO) {
        try {
            val res = api.submitComplaint(SubmitComplaintRequest(category, subject, description))
            if (res.isSuccessful && res.body()?.success == true && res.body()?.complaint != null) {
                Result.success(res.body()!!.complaint!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to submit complaint"
                } else {
                    ApiErrorParser.parse(res, "Failed to submit complaint")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to submit complaint.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun getReviews(): Result<List<MemberReviewDto>> = withContext(Dispatchers.IO) {
        try {
            val res = api.getFeedbackHistory()
            if (res.isSuccessful && res.body()?.success == true) {
                Result.success(res.body()?.reviews ?: emptyList())
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to load reviews"
                } else {
                    ApiErrorParser.parse(res, "Failed to load reviews")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to load reviews.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun submitReview(rating: Int, category: String, message: String): Result<MemberReviewDto> =
        withContext(Dispatchers.IO) {
            try {
                val res = api.submitFeedback(SubmitReviewRequest(rating = rating, category = category, message = message))
                if (res.isSuccessful && res.body()?.success == true && res.body()?.review != null) {
                    Result.success(res.body()!!.review!!)
                } else {
                    val errorMsg = if (res.isSuccessful) {
                        res.body()?.error ?: "Failed to submit review"
                    } else {
                        ApiErrorParser.parse(res, "Failed to submit review")
                    }
                    Result.failure(Exception(errorMsg))
                }
            } catch (e: Exception) {
                val msg = ApiErrorParser.mapThrowable(e, "Failed to submit review.")
                Result.failure(Exception(msg))
            }
        }

    suspend fun getOutOfStationRequests(): Result<List<OutOfStationRequestDto>> =
        withContext(Dispatchers.IO) {
            try {
                val res = api.getOutOfStationState()
                if (res.isSuccessful && res.body()?.success == true) {
                    Result.success(res.body()?.requests ?: emptyList())
                } else {
                    val errorMsg = if (res.isSuccessful) {
                        res.body()?.error ?: "Failed to load Out of Station requests"
                    } else {
                        ApiErrorParser.parse(res, "Failed to load Out of Station requests")
                    }
                    Result.failure(Exception(errorMsg))
                }
            } catch (e: Exception) {
                val msg = ApiErrorParser.mapThrowable(e, "Failed to load Out of Station requests.")
                Result.failure(Exception(msg))
            }
        }

    suspend fun submitOutOfStationRequest(
        departureDate: String,
        returnDate: String,
        note: String?
    ): Result<OutOfStationRequestDto> = withContext(Dispatchers.IO) {
        try {
            val res = api.submitOutOfStation(
                SubmitOutOfStationRequest(
                    departureDate = departureDate,
                    returnDate = returnDate,
                    note = note
                )
            )
            if (res.isSuccessful && res.body()?.success == true && res.body()?.request != null) {
                Result.success(res.body()!!.request!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to submit Out of Station request"
                } else {
                    ApiErrorParser.parse(res, "Failed to submit Out of Station request")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to submit Out of Station request.")
            Result.failure(Exception(msg))
        }
    }

    suspend fun submitVisitAccountability(
        visitId: String,
        memberWorkSummary: String,
        cashGivenToStaff: Double,
        cashReturnedByStaff: Double,
        memberCashNote: String?,
        staffRating: Int,
        staffReviewText: String?
    ): Result<AssignedVisitDto> = withContext(Dispatchers.IO) {
        try {
            val res = api.submitVisitAccountability(
                visitId = visitId,
                request = SubmitVisitAccountabilityRequest(
                    memberWorkSummary = memberWorkSummary.trim(),
                    cashGivenToStaff = cashGivenToStaff,
                    cashReturnedByStaff = cashReturnedByStaff,
                    memberCashNote = memberCashNote?.trim()?.takeIf { it.isNotEmpty() },
                    staffRating = staffRating,
                    staffReviewText = staffReviewText?.trim()?.takeIf { it.isNotEmpty() }
                )
            )
            if (res.isSuccessful && res.body()?.success == true && res.body()?.visit != null) {
                Result.success(res.body()!!.visit!!)
            } else {
                val errorMsg = if (res.isSuccessful) {
                    res.body()?.error ?: "Failed to save visit review"
                } else {
                    ApiErrorParser.parse(res, "Failed to save visit review")
                }
                Result.failure(Exception(errorMsg))
            }
        } catch (e: Exception) {
            val msg = ApiErrorParser.mapThrowable(e, "Failed to save visit review.")
            Result.failure(Exception(msg))
        }
    }
}
