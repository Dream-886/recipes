package cloud.aiyz.zhuoji.nativeapp

import android.app.Activity
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.ui.zIndex
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.*
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import cloud.aiyz.zhuoji.nativeapp.R
import cloud.aiyz.zhuoji.nativeapp.data.AuthStore
import cloud.aiyz.zhuoji.nativeapp.data.Recipe
import cloud.aiyz.zhuoji.nativeapp.data.RecipeDraft
import cloud.aiyz.zhuoji.nativeapp.ui.*
import kotlinx.coroutines.delay
import androidx.compose.foundation.shape.RoundedCornerShape

sealed interface Screen {
    data object Main : Screen
    data class Detail(val recipe: Recipe) : Screen
    data class RecipeShare(val recipe: Recipe) : Screen
    data object Profile : Screen
    data object EditProfile : Screen
    data object Points : Screen
    data object Notifications : Screen
    data class UserProfile(val userId: String) : Screen
    data class UserList(val userId: String, val followers: Boolean) : Screen
    data object Settings : Screen
    data object Feedback : Screen
    data object Changelog : Screen
    data object BlockedUsers : Screen
    data class Admin(val reloadKey: Int) : Screen
    data class AdminUserEdit(val user: AdminUserRow) : Screen
    data class AdminSub(val kind: AdminSubKind) : Screen
    data class Editor(val draft: RecipeDraft) : Screen
    data object Scan : Screen
    data object Share : Screen
    data class Timer(val label: String, val seconds: Double) : Screen
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        AuthStore.init(this)
        initToast(this)
        setContent {
            val skin = skinById(AuthStore.nativeSkin)
            val view = LocalView.current
            SideEffect {
                val window = (view.context as? Activity)?.window ?: return@SideEffect
                WindowCompat.setDecorFitsSystemWindows(window, false)
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    window.isNavigationBarContrastEnforced = false
                }
                window.statusBarColor = skin.bg.toArgb()
                window.navigationBarColor = skin.bg.toArgb()
                WindowCompat.getInsetsController(window, view).apply {
                    isAppearanceLightStatusBars = !skin.dark
                    isAppearanceLightNavigationBars = !skin.dark
                }
            }
            Box(Modifier.fillMaxSize().background(skin.bg)) {
                Box(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().imePadding()) {
                    CompositionLocalProvider(LocalSkin provides skin) {
                        RootApp()
                    }
                }
            }
        }
    }
}

@Composable
private fun RootApp() {
    val skin = LocalSkin.current
    var started by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        if (!started) {
            started = true
            AuthStore.bootstrap()
            AuthStore.checkUpdate()
        }
    }
    LaunchedEffect(Unit) {
        while (true) {
            delay(2000)
            if (AuthStore.user != null) AuthStore.refreshUnread()
        }
    }
    val stage = when {
        !AuthStore.ready -> 0
        AuthStore.user == null -> 1
        else -> 2
    }
    BackHandler(enabled = AuthStore.showUpdate && AuthStore.updateForced) {}
    Box(Modifier.fillMaxSize()) {
        AnimatedContent(
            targetState = stage,
            transitionSpec = { fadeIn(tween(280)) togetherWith fadeOut(tween(200)) },
            label = "root"
        ) { s ->
            when (s) {
                0 -> SplashPoster(Modifier.fillMaxSize())
                1 -> LoginScreen()
                else -> AppNav()
            }
        }
        if (AuthStore.showUpdate) {
            AuthStore.updateInfo?.let { info ->
                UpdateOverlay(
                    info = info,
                    forced = AuthStore.updateForced,
                    onDismiss = { if (!AuthStore.updateForced) AuthStore.showUpdate = false }
                )
            }
        }
    }
}

private data class Route(val screen: Screen, val depth: Int, val animDir: Int)

@Composable
private fun AppNav() {
    val stack = remember { mutableStateListOf<Screen>(Screen.Main) }
    var adminReload by remember { mutableStateOf(0) }
    var mainReload by remember { mutableStateOf(0) }
    var navDir by remember { mutableStateOf(1) }

    fun push(screen: Screen) { navDir = 1; stack.add(screen) }
    fun pop() { if (stack.size > 1) { navDir = -1; stack.removeAt(stack.lastIndex) } }
    fun popToMain() { if (stack.size > 1) { navDir = -1; while (stack.size > 1) stack.removeAt(stack.lastIndex) } }

    BackHandler(enabled = stack.size > 1) { pop() }

    // iOS NavigationStack 质感：不透明页面横向推入/推出，旧页只向左让出 1/3 宽度并带一点视差，
    // 不再用整页淡入淡出（淡入淡出会透出下面那页，看着像两层重影）。
    val iosEase = CubicBezierEasing(0.32f, 0.72f, 0f, 1f)
    val rootShift by animateDpAsState(
        targetValue = if (stack.size > 1) (-32).dp else 0.dp,
        animationSpec = tween(340, easing = iosEase),
        label = "rootShift"
    )

    Box(Modifier.fillMaxSize()) {
        // 主页面常驻底层（对齐 iOS NavigationStack）：进出设置、详情、搜索等不销毁主页面，
        // 返回时菜谱列表、当前分类、滚动位置和已加载的图片都原样保留，不再重新转圈加载。
        Box(
            Modifier.fillMaxSize().zIndex(0f)
                .graphicsLayer { translationX = rootShift.toPx() }
        ) {
            MainScreen(
                reloadKey = mainReload,
                onOpenDetail = { push(Screen.Detail(it)) },
                onOpenProfile = { push(Screen.Profile) },
                onOpenEditor = { push(Screen.Editor(it)) },
                onOpenScan = { push(Screen.Scan) },
                onOpenNotifications = { push(Screen.Notifications) },
                onOpenUser = { push(Screen.UserProfile(it)) }
            )
        }

        AnimatedContent(
            targetState = if (stack.size > 1) Route(stack.last(), stack.size, navDir) else null,
            transitionSpec = {
                val forward = navDir >= 0
                if (forward) {
                    slideInHorizontally(tween(340, easing = iosEase)) { it } togetherWith
                        slideOutHorizontally(tween(340, easing = iosEase)) { -it / 3 }
                } else {
                    slideInHorizontally(tween(320, easing = iosEase)) { -it / 3 } togetherWith
                        slideOutHorizontally(tween(320, easing = iosEase)) { it }
                }
            },
            label = "nav",
            modifier = Modifier.fillMaxSize().zIndex(2f)
        ) { route ->
            if (route != null) {
                // 推入时新页盖在旧页上；返回时被退出那一页盖在上一页上，避免半透明或前后顺序颠倒的“重影”。
                val isTarget = stack.size > 1 && route.depth == stack.size
                val routeZ = if (navDir >= 0) { if (isTarget) 2f else 1f } else { if (isTarget) 1f else 2f }
                // 盖在主页面上，吃掉空白处的点击，避免点到下面主页面的卡片
                Box(
                    Modifier.fillMaxSize().zIndex(routeZ).clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null
                    ) {}
                ) {
                    when (val s = route.screen) {
                        Screen.Main -> {}
                        is Screen.Detail -> DetailScreen(
                            recipe = s.recipe,
                            onBack = { pop() },
                            onOpenEditor = { push(Screen.Editor(it)) },
                            onOpenTimer = { label, seconds -> push(Screen.Timer(label, seconds)) },
                            onOpenShare = { push(Screen.RecipeShare(it)) },
                            onOpenAuthor = { push(Screen.UserProfile(it)) },
                            onChanged = { adminReload++; mainReload++ }
                        )
                        is Screen.RecipeShare -> RecipeShareScreen(recipe = s.recipe, onBack = { pop() })
                        Screen.Profile -> ProfileScreen(
                            onBack = { pop() },
                            onEditProfile = { push(Screen.EditProfile) },
                            onNotifications = { push(Screen.Notifications) },
                            onSettings = { push(Screen.Settings) },
                            onAdmin = { push(Screen.Admin(adminReload)) },
                            onPoints = { push(Screen.Points) },
                            onShare = { push(Screen.Share) },
                            onFeedback = { push(Screen.Feedback) },
                            onOpenFollowers = { push(Screen.UserList(AuthStore.user?.id ?: "", true)) },
                            onOpenFollowing = { push(Screen.UserList(AuthStore.user?.id ?: "", false)) }
                        )
                        Screen.Notifications -> NotificationsScreen(onBack = { pop() })
                        is Screen.UserProfile -> UserProfileScreen(
                            userId = s.userId,
                            onBack = { pop() },
                            onOpenRecipe = { push(Screen.Detail(it)) },
                            onOpenFollowers = { push(Screen.UserList(it, true)) },
                            onOpenFollowing = { push(Screen.UserList(it, false)) }
                        )
                        is Screen.UserList -> UserListScreen(
                            userId = s.userId,
                            followers = s.followers,
                            onBack = { pop() },
                            onOpenUser = { push(Screen.UserProfile(it)) }
                        )
                        Screen.Feedback -> FeedbackScreen(onBack = { pop() })
                        Screen.EditProfile -> EditProfileScreen(onBack = { pop() })
                        Screen.Points -> PointsScreen(onBack = { pop() })
                        Screen.Settings -> SettingsScreen(onBack = { pop() }, onOpenChangelog = { push(Screen.Changelog) }, onOpenBlacklist = { push(Screen.BlockedUsers) })
                        Screen.Changelog -> ChangelogScreen(onBack = { pop() })
                        Screen.BlockedUsers -> BlockedUsersScreen(onBack = { pop() })
                        is Screen.Admin -> AdminScreen(
                            onBack = { pop() },
                            onEditUser = { push(Screen.AdminUserEdit(it)) },
                            onOpenSub = { push(Screen.AdminSub(it)) },
                            reloadKey = adminReload
                        )
                        is Screen.AdminUserEdit -> AdminUserEditScreen(
                            user = s.user,
                            onBack = { pop() },
                            onSaved = { adminReload++; mainReload++ }
                        )
                        is Screen.AdminSub -> AdminSubScreen(
                            kind = s.kind,
                            onBack = { pop() },
                            onSettingsChanged = { adminReload++ }
                        )
                        is Screen.Editor -> EditorScreen(
                            draft = s.draft,
                            onBack = { pop() },
                            onSaved = { mainReload++; adminReload++; popToMain() }
                        )
                        Screen.Scan -> ScanScreen(
                            onBack = { pop() },
                            onFinish = { draft ->
                                stack.removeAt(stack.lastIndex)
                                navDir = 1
                                stack.add(Screen.Editor(draft))
                            }
                        )
                        Screen.Share -> ShareScreen(onBack = { pop() })
                        is Screen.Timer -> TimerScreen(label = s.label, seconds = s.seconds, onBack = { pop() })
                    }
                }
            }
        }
    }
}
