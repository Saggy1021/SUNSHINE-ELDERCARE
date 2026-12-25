package `in`.sunshineeldercare.member.ui.navigation

sealed class Screen(val route: String) {
    object Splash : Screen("splash")
    object Login : Screen("login")
    object Activation : Screen("activation")
    object LocationOnboarding : Screen("location_onboarding")
    object Dashboard : Screen("dashboard")
    object Care : Screen("care")
    object Membership : Screen("membership")
    object OutOfStation : Screen("out_of_station")
    object Documents : Screen("documents")
    object Complaints : Screen("complaints")
    object Review : Screen("review")
    object Profile : Screen("profile")
    object Renew : Screen("renew")
}
