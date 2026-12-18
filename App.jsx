import { Component, useCallback, useEffect, useRef, useState } from 'react';
import './style.css';
import './wechat.css';
import './transitions.css';
import './skins.css';
import './sharePages.css';
import './safearea.css';
import Icon from './components/Icons.jsx';
import TabBar from './components/TabBar.jsx';
import { forgetImage } from './components/Photo.jsx';
import Portal from './components/Portal.jsx';
import PullToRefresh from './components/PullToRefresh.jsx';
import ShareSheet from './components/ShareSheet.jsx';
import NoticeSheet from './components/NoticeSheet.jsx';
import SiteActivity from './components/SiteActivity.jsx';
import Splash from './components/Splash.jsx';
import { TimerIndicator, TimerSheet } from './components/TimerButton.jsx';
import { asText, copyText } from './lib/format.js';
import { allRecipes, deleteImages, deleteRecipe, putImage, putRecipe, uid } from './lib/db.js';
import { cloudReady, fetchRecipes, pushLocalToCloud, pushRecipe, removeRecipe, unreadNotifications, uploadPhoto, fetchSiteConfig, requestAiCover } from './lib/cloud.js';
import { SEED_RECIPES } from './lib/seed.js';
import { useLayout } from './lib/ui.js';
import { refreshApp } from './lib/version.js';
import { initNative, onNativeBack, exitNativeApp, shareUrl } from './lib/native.js';
import { forgetServings } from './lib/scaling.js';
import { getTimer, startTimer } from './lib/timer.js';
import Detail from './screens/Detail.jsx';
import Editor from './screens/Editor.jsx';
import Library from './screens/Library.jsx';
import Scan from './screens/Scan.jsx';
import Settings from './screens/Settings.jsx';
import Profile from './screens/Profile.jsx';
import Square from './screens/Square.jsx';
import ProfileEdit from './screens/ProfileEdit.jsx';
import Share from './screens/Share.jsx';
import Admin from './screens/Admin.jsx';
import Points from './screens/Points.jsx';
import Notifications from './screens/Notifications.jsx';
import Login from './screens/Login.jsx';
import { haptic } from './lib/haptic.js';
import { refresh as refreshAuth, signOut, takePreloaded, useAuth } from './lib/auth.js';

const byUpdated = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);

class Guard extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="crash">
          <h1>页面出了点问题</h1>
          <p>{String(this.state.error && this.state.error.message)}</p>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>再试一次</button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [recipes, setRecipes] = useState(null);
  const [view, setView] = useState({ name: 'library' });
  // 转场方向：push 右进、pop 右出、tab 只淡入。dir 决定 keyframes，seq 强制重播。
  const [navDir, setNavDir] = useState('tab');
  const [navSeq, setNavSeq] = useState(0);
  const [dragX, setDragX] = useState(0);
  const swipeState = useRef(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // 从哪里打开搜索，就先搜哪一份：在广场点搜索默认搜广场。
  const [searchScope, setSearchScope] = useState('mine');
  // 搜索会话：从结果点进详情前，记下当时列表滚到哪、点的是哪条。
  // 返回时按这份记录把搜索面板原样摆回去。restoreSeq 每次返回 +1，只认最新那次。
  const searchSession = useRef(null);
  const [searchRestoreSeq, setSearchRestoreSeq] = useState(0);
  const [tag, setTag] = useState('');
  const [toast, setToast] = useState('');
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [loadSeq, setLoadSeq] = useState(0);
  const loadToken = useRef({ alive: true });
  const [timerOpen, setTimerOpen] = useState(false);
  const [pendingTimer, setPendingTimer] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [sheetSure, setSheetSure] = useState(false);
  const [shareFor, setShareFor] = useState(null);
  // 未读通知数：挂在「我的 → 通知」那一行，读完由通知页回写。
  const [unread, setUnread] = useState(0);
  // 识别进行中（或失败页）：把底部标签栏收起来，这时候切页只会白等一场。
  const [scanBusy, setScanBusy] = useState(false);
  // 网络降级模式：弱网时保留本地数据可用，写操作置灰
  const [degraded, setDegraded] = useState(false);
  // 首页运营配置：推荐位、活动等，由管理员下发。
  const [siteConfig, setSiteConfig] = useState(null);
  const layout = useLayout();
  const auth = useAuth();
  // 每一页各记一个滚动位置，来回切标签还能回到原处。
  const scrolls = useRef({});
  // 编辑页、识别页在离开前的确认，由页面自己注册进来。
  const leaveGuard = useRef(null);
  const toastTimer = useRef(null);

  const notify = useCallback((message) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2400);
  }, []);

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  // 通知未读数：进应用拿一次；公告弹窗点了「知道了」也重新算一遍。
  const refreshUnread = useCallback(() => {
    if (!auth.user) {
      setUnread(0);
      return;
    }
    unreadNotifications()
      .then((data) => setUnread((data && data.unread) || 0))
      .catch(() => {});
  }, [auth.user]);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  // 同步 auth 里的 degraded 状态
  useEffect(() => {
    if (auth.degraded !== undefined) setDegraded(auth.degraded);
  }, [auth.degraded]);

  // 拉一次云端菜谱，返回 Promise；下拉刷新和首次加载共用这一份逻辑。
  // silent 为真时不把列表清成 null（那样整页会闪成开屏），只在后台换数据。
  const loadRecipes = useCallback(async ({ silent } = {}) => {
    if (!auth.ready || !auth.user) return;
    const mine = { alive: true };
    loadToken.current = mine;
    if (!silent) setRecipes(null);
    setLoadError('');
    try {
      // 启动那一趟已经和登录校验一起发出去了，这里直接取结果；
      // 没有的话（刷新、切账号）再自己拉一次。
      const preloaded = silent ? null : takePreloaded();
      const remote = await (preloaded || fetchRecipes());
      if (!mine.alive) return;
      if (!remote) {
        setOffline(true);
        let local = [];
        try {
          local = await allRecipes();
        } catch (error) {
          console.warn('[storage]', error);
        }
        if (!mine.alive) return;
        if (local.length) {
          setRecipes(local.sort(byUpdated));
          return;
        }
        setLoadError('连不上服务器，检查一下网络');
        if (!silent) setRecipes(null);
        return;
      }

      // 老数据迁移：这道菜本机有、云端没有，就搬上去。每个账号每台设备只做一次，
      // 免得在云端删掉的菜谱又被本机搬回来。
      const migratedKey = `recipes.migrated.${auth.user.id}`;
      let list = remote;
      if (!localStorage.getItem(migratedKey)) {
        localStorage.setItem(migratedKey, '1');
        let local = [];
        try {
          local = await allRecipes();
        } catch (error) {
          console.warn('[storage]', error);
        }
        const known = new Set(remote.map((item) => item.id));
        const missing = local.filter((item) => !known.has(item.id));
        if (missing.length) {
          notify(`正在把本机 ${missing.length} 道菜搬到云端…`);
          const pushed = await pushLocalToCloud(missing);
          if (!mine.alive) return;
          list = [...pushed, ...remote];
        }
      }

      setRecipes(list.sort(byUpdated));
      setOffline(false);
    } catch (error) {
      if (!mine.alive) return;
      setOffline(true);
      if (!silent) {
        setLoadError('连不上服务器，检查一下网络');
        setRecipes(null);
      }
    }
  // 只认 id，不认整个 user 对象：refreshAuth() 每次都会换一个新对象，
  // 那会让这个函数重新生成、下面的 effect 跟着重跑，把列表清成 null，
  // 刚存完跳到详情页就白屏了。
  }, [auth.ready, auth.user ? auth.user.id : '', notify]);

  // 个人主页的「刷新数据」：清缓存、重新载入，拿到最新版本。
  const [refreshing, setRefreshing] = useState(false);
  const doRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await refreshApp();
    } catch {
      setRefreshing(false);
    }
  }, [refreshing]);

  // 下拉刷新：静默重拉，失败就留着旧数据，只提示一句。
  const refreshLibrary = useCallback(async () => {
    await loadRecipes({ silent: true });
    if (loadError) notify('没刷到新的，网络好像不太稳');
  }, [loadRecipes, loadError, notify]);


  // 登录之后才拉菜谱：没登录时连接口都不该碰。
  const userId = auth.user ? auth.user.id : '';
  useEffect(() => {
    loadRecipes({ silent: false });
    return () => {
      if (loadToken.current) loadToken.current.alive = false;
    };
  }, [userId, loadSeq, loadRecipes]);

  // 首页运营配置：登录后拉取，供 Library/Square 渲染 hero。
  useEffect(() => {
    if (!auth.user) return;
    let mounted = true;
    fetchSiteConfig()
      .then((data) => {
        if (mounted) setSiteConfig(data && data.siteConfig ? data.siteConfig : null);
      })
      .catch(() => {});
    return () => { mounted = false; };
  }, [auth.user ? auth.user.id : '']);

  useEffect(() => {
    const target = scrolls.current[view.name] || 0;
    // 不用 rAF：WebView 切后台时 rAF 会停，回来位置就丢了；setTimeout 不受影响。
    // 打两枪是为了防图片加载晚导致高度变化，第二枪把位置钉住。
    const timers = [
      setTimeout(() => window.scrollTo(0, target), 0),
      setTimeout(() => window.scrollTo(0, target), 150),
    ];
    return () => timers.forEach((handle) => clearTimeout(handle));
  }, [view]);

  // 换页之前记下这一页滚到哪儿了，切回来还停在原处。
  const go = (next, dir = 'push') => {
    scrolls.current[view.name] = window.scrollY;
    setNavDir(dir);
    setNavSeq((value) => value + 1);
    setView(next);
  };

  const openDetail = (id, from, opts) => {
    scrolls.current.detail = 0;
    const next = { name: 'detail', id, from: from || 'library' };
    // 从广场搜索点进来的菜，详情页要保留「别人家的菜」那套（加入我的菜谱）。
    if (opts && opts.square) next.square = true;
    go(next, 'push');
  };

  // 返回就是回「上一页」，不是一律回菜谱库。
  // 每一页在进入时都记了 from（从哪来），这里照着回去。
  const back = () => {
    if (view.name === 'detail') {
      // 从搜索结果点进来：回到搜索面板，搜索词、范围、滚动位置都还在。
      if (view.from === 'search') {
        setSearchOpen(true);
        setSearchRestoreSeq((value) => value + 1);
        return go({ name: 'library' }, 'pop');
      }
      return go({ name: view.from === 'square' ? 'square' : 'library' }, 'pop');
    }
    if (view.name === 'profile-edit') return go({ name: 'profile' }, 'pop');
    if (view.name === 'admin') return go({ name: 'profile' }, 'pop');
    if (view.name === 'points') return go({ name: 'profile' }, 'pop');
    if (view.name === 'notifications') return go({ name: 'profile' }, 'pop');
    if (view.name === 'share') return go({ name: 'profile' }, 'pop');
    if (view.name === 'settings') return go(view.from || { name: 'profile' }, 'pop');
    if (view.name === 'scan') return go(view.from || { name: 'library' }, 'pop');
    return go({ name: 'library' }, 'pop');
  };

  // 边缘右滑返回：起点在左侧 44px 内、位移以横向为主才认，不抢纵向滚动。
  const canSwipeBack = () => ['detail', 'settings', 'scan', 'editor', 'profile-edit', 'admin', 'points', 'notifications', 'share'].includes(view.name);

  const swipeBack = () => {
    if (!mayLeave()) return;
    if (view.name === 'editor') {
      setNavDir('pop');
      setNavSeq((value) => value + 1);
      setView(view.from || { name: 'library' });
      return;
    }
    back();
  };

  const onSwipeStart = (event) => {
    if (!canSwipeBack()) return;
    const touch = event.touches[0];
    swipeState.current = { x: touch.clientX, y: touch.clientY, dx: 0, active: touch.clientX <= 44 };
  };

  const onSwipeMove = (event) => {
    const state = swipeState.current;
    if (!state || !state.active) return;
    const touch = event.touches[0];
    const dx = touch.clientX - state.x;
    const dy = touch.clientY - state.y;
    if (dy > 36 && Math.abs(dy) > Math.abs(dx)) { state.active = false; setDragX(0); return; }
    if (dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      state.dx = dx;
      setDragX(dx);
      if (event.cancelable) event.preventDefault();
    }
  };

  const onSwipeEnd = () => {
    const state = swipeState.current;
    swipeState.current = null;
    const dx = state ? state.dx : 0;
    setDragX(0);
    if (dx > 88) swipeBack();
  };

  const openEditor = (initial, from) => {
    scrolls.current.editor = 0;
    go({ name: 'editor', initial, from: from || { name: 'library' } }, 'push');
  };

  // 当前页面属于哪个标签：详情算「菜谱」，从详情进来编辑也算「菜谱」。
  const activeTab = (() => {
    // 从广场点进来的详情/常看模式要先判，否则会被下面那条「detail 算菜谱」吃掉，
    // 底部就跳回菜谱了。
    if (view.name === 'detail' && view.from === 'square') return 'square';
    if (view.name === 'library' || view.name === 'detail') return 'library';
    if (view.name === 'scan') return 'scan';
    if (view.name === 'profile' || view.name === 'settings' || view.name === 'profile-edit' || view.name === 'admin' || view.name === 'points' || view.name === 'notifications' || view.name === 'share') return 'me';
    if (view.name === 'square') return 'square';
    if (view.name === 'editor') {
      const from = (view.from && view.from.name) || 'library';
      if (from === 'detail') return 'library';
      if (from === 'scan') return 'scan';
      return 'new';
    }
    return 'library';
  })();

  const tabRoot = {
    library: { name: 'library' },
    scan: { name: 'scan', from: { name: 'library' } },
    square: { name: 'square' },
    me: { name: 'profile' },
  };

  const atTabRoot = (tab) => {
    if (tab === 'library') return view.name === 'library';
    if (tab === 'scan') return view.name === 'scan';
    if (tab === 'square') return view.name === 'square';
    if (tab === 'me') return view.name === 'profile';
    return view.name === 'editor' && activeTab === 'new';
  };

  // 编辑一半就切走会丢内容，交给编辑页自己问一句。
  const mayLeave = () => (leaveGuard.current ? leaveGuard.current() : true);

  const goTab = (tab) => {
    if (atTabRoot(tab)) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (!mayLeave()) return;
    setSearchOpen(false);
    if (tab === 'new') openEditor({ photos: [] });
    else go(tabRoot[tab], 'tab');
  };

  // 底部搜索圆钮：直接开全屏搜索面板（搜索栏已经不在菜谱页上）
  const openSearch = () => {
    // 从「搜索打开的详情」再点搜索钮，等于退回那一屏搜索，范围不能重置。
    const backToSearch = view.name === 'detail' && view.from === 'search';
    if (!backToSearch) setSearchScope(view.name === 'square' ? 'square' : 'mine');
    if (view.name !== 'library' && view.name !== 'detail') {
      if (!mayLeave()) return;
      go({ name: 'library' }, 'tab');
    } else if (view.name === 'detail') {
      back();
    }
    setSearchOpen(true);
  };

  // 原生 App：状态栏样式同步 + 安卓物理返回键按页面层级返回
  const nativeBackRef = useRef(null);
  nativeBackRef.current = () => {
    if (searchOpen) {
      setSearchOpen(false);
      return;
    }
    if (timerOpen) {
      setTimerOpen(false);
      return;
    }
    if (sheet) {
      setSheet(null);
      return;
    }
    if (shareFor) {
      setShareFor(null);
      return;
    }
    if (view.name === 'library' || view.name === 'square' || view.name === 'profile') {
      exitNativeApp();
      return;
    }
    if (!mayLeave()) return;
    if (view.name === 'editor') {
      setNavDir('pop');
      setNavSeq((value) => value + 1);
      setView(view.from || { name: 'library' });
      return;
    }
    back();
  };
  useEffect(() => initNative(), []);
  useEffect(() => {
    let off = null;
    let done = false;
    onNativeBack(() => {
      if (nativeBackRef.current) nativeBackRef.current();
    }).then((fn) => {
      if (done) {
        if (fn) fn();
      } else {
        off = fn;
      }
    });
    return () => {
      done = true;
      if (off) off();
    };
  }, []);

  // 列表还没到（null）时不能直接 find，否则一存完就白屏。
  const current = view.name === 'detail' && recipes ? recipes.find((recipe) => recipe.id === view.id) || null : null;

  // 我的菜谱只看自己加的，广场看别人加的。
  const myId = auth.user ? auth.user.id : '';
  const myRecipes = (recipes || []).filter((recipe) => recipe.authorId === myId);
  // 广场只放别人加的菜：自己加的在「我的菜谱」里，不用再重复一遍。
  const squareRecipes = (recipes || []).filter((recipe) => recipe.authorId !== myId);
  // 广场里哪些已经收进自己库了（按来源 id 认，不看标题）
  const addedFrom = new Set(myRecipes.filter((recipe) => recipe.fromId).map((recipe) => recipe.fromId));

  // 广场里「添加到我的菜谱库」= 复制一份到自己名下，可以随便改；原作还留在原作者那儿。
  const addToMine = async (recipe) => {
    if (degraded) { notify('网络不稳，等有网再添加'); return; }
    if (!auth.user || !recipe) return;
    const copy = {
      ...recipe,
      id: uid(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      authorId: auth.user.id,
      authorName: auth.user.nick,
      fromId: recipe.id,
      fromName: recipe.authorName || '',
      copyOf: recipe.id,
    };
    try {
      await pushRecipe(copy);
    } catch (error) {
      notify((error && error.message) || '没加成功，再试一次');
      return;
    }
    const stored = { ...copy };
    delete stored.copyOf;
    haptic('light');
    refreshAuth();
    setRecipes((list) => [stored, ...(list || []).filter((item) => item.id !== stored.id)]);
    notify('已加到我的菜谱');
  };

  const save = async (draft) => {
    if (degraded) { notify('网络不稳，等有网再保存'); return; }
    const imageIds = [];
    let cloudPhotos = cloudReady();
    for (const photo of draft.photos || []) {
      if (photo.id) {
        imageIds.push(photo.id);
        continue;
      }
      if (!photo.blob) continue;
      if (cloudPhotos) {
        try {
          imageIds.push(await uploadPhoto(photo));
          continue;
        } catch (error) {
          // 云端存不下就别把菜谱也弄丢，退成本机存一份。
          console.warn('[cloud] 照片上传失败', error);
          cloudPhotos = false;
        }
      }
      const id = uid();
      await putImage({ id, blob: photo.blob, thumb: photo.thumb || photo.blob, w: photo.width, h: photo.height, createdAt: Date.now() });
      imageIds.push(id);
    }

    const now = Date.now();
    const recipe = {
      id: draft.id || uid(),
      title: draft.title || '未命名菜谱',
      ingredients: draft.ingredients || [],
      steps: draft.steps || [],
      tags: draft.tags || [],
      notes: draft.notes || '',
      servings: draft.servings || '',
      time: draft.time || '',
      imageIds,
      createdAt: draft.createdAt || now,
      updatedAt: now,
    };

    // 本地这份也要带作者：编辑不该改作者，漏了这一条的话界面会把它当成
    // 「别人的菜」，从我的菜谱里消失、跑到广场去，看着像被删了。
    const prev = (recipes || []).find((item) => item.id === recipe.id);
    recipe.authorId = (prev && prev.authorId) || (auth.user && auth.user.id) || '';
    recipe.authorName = (prev && prev.authorName) || (auth.user && (auth.user.nick || auth.user.username)) || '';
    if (prev && (prev.fromId || prev.fromName)) {
      recipe.fromId = prev.fromId;
      recipe.fromName = prev.fromName;
    }
    if (prev && prev.aiCover) recipe.aiCover = prev.aiCover;

    // 先写云端——写不进去就告诉用户，别让人以为存好了。
    let saved = recipe;
    if (cloudReady()) {
      try {
        saved = (await pushRecipe(recipe)) || recipe;
      } catch (error) {
        notify(error.message || '存到云端失败，请再试一次');
        return;
      }
    }
    try {
      await putRecipe(saved);
    } catch (error) {
      console.warn('[storage]', error);
    }

    // 用户改过食材，旧的记忆份量基准就不可信了：回到原方（S10）。
    forgetServings(recipe.id);

    const removed = (draft.originalImageIds || []).filter((id) => !imageIds.includes(id));
    if (removed.length) {
      try {
        await deleteImages(removed);
      } catch (error) {
        console.warn('[storage]', error);
      }
      removed.forEach(forgetImage);
    }

    const wasEdit = Boolean(draft.id);
    refreshAuth();
    setRecipes((list) => [saved, ...(list || []).filter((item) => item.id !== saved.id)]);
    // 存完回到详情，但「这次详情是从哪进来的」要接着记着（比如从搜索点进来的），
    // 否则返回键会把这条路忘掉，直接回菜谱库。
    const origin = view.from || { name: 'library' };
    const fromDetail = origin.name === 'detail';
    setView({
      name: 'detail',
      id: saved.id,
      from: fromDetail ? origin.from : (origin.name === 'square' ? 'square' : 'library'),
      square: fromDetail ? origin.square : (origin.name === 'square' ? true : undefined),
    });
    notify(wasEdit ? '已保存修改' : '已存进灼记');
    // 新建/编辑的无图菜谱：后台自动生成一张 AI 封面，不阻塞保存；失败也不影响菜谱。
    if (cloudReady() && !(saved.imageIds || []).length && !saved.aiCover) {
      const coverId = saved.id;
      requestAiCover(coverId)
        .then((data) => {
          const covered = data && data.recipe;
          if (!covered || !covered.aiCover) return;
          setRecipes((list) => (list || []).map((item) => (item.id === coverId ? { ...item, aiCover: covered.aiCover } : item)));
        })
        .catch(() => {});
    }
  };

  const remove = async (recipe) => {
    if (degraded) { notify('网络不稳，等有网再删除'); return; }
    try {
      if (cloudReady()) {
        try {
          await removeRecipe(recipe.id);
        } catch (error) {
          notify(error.message || '云端删除失败，请再试一次');
          return;
        }
      }
      await deleteRecipe(recipe);
      (recipe.imageIds || []).forEach(forgetImage);
      setRecipes((list) => (list || []).filter((item) => item.id !== recipe.id));
      haptic('warning');
      refreshAuth();
      setView({ name: 'library' });
      notify('已删除');
    } catch (error) {
      notify(error.message || '删除失败，请再试一次');
    }
  };

  // 长按列表卡片弹出的操作表：复制 / 删除。
  const openSheet = (recipe) => {
    setSheetSure(false);
    setSheet(recipe);
  };

  // 步骤上的计时按钮：有计时在跑就先问一句要不要替换（B9），没有就直接开始。
  const requestTimer = (detail) => {
    const current = getTimer();
    const request = { ...detail, recipeId: view.id || '' };
    if (current && current.running) {
      setPendingTimer(request);
      setTimerOpen(true);
      return;
    }
    startTimer(request);
    setPendingTimer(null);
    setTimerOpen(true);
  };

  const replaceTimer = () => {
    if (!pendingTimer) return;
    startTimer(pendingTimer);
    setPendingTimer(null);
  };

  const shareApp = async () => {
    const url = 'https://app.aiyz.cloud/';
    const result = await shareUrl({ title: '灼记', text: '百味配方，一同共享｜咱家的菜谱都在这儿', url });
    if (result === 'shared' || result === 'cancelled') return;
    const ok = await copyText(url);
    notify(ok ? '链接已复制，发给朋友就行' : '复制失败，可以手动发这个地址');
  };

  const copy = async (recipe) => {
    const ok = await copyText(asText(recipe));
    notify(ok ? '菜谱文字已复制' : '复制失败，可以长按选中文字');
  };

  if (!auth.ready) return <Splash />;

  if (!auth.user) return <Login onDone={() => refreshAuth()} notice={auth.error} />;

  // 注册完还要管理员点通过：先别让他进菜谱页，但能退出、能刷新看状态。
  if (auth.user.approved === false) {
    return (
      <div className="auth">
        <div className="auth-brand">
          <span className="auth-mark">灼</span>
          <h1>等管理员通过</h1>
        </div>
        <button type="button" className="btn primary auth-submit" onClick={() => refreshAuth()}>
          看看通过了没
        </button>
        <button type="button" className="btn ghost auth-submit" onClick={() => signOut()}>
          退出登录
        </button>
      </div>
    );
  }

  if (recipes === null) {
    return (
      <Splash
        failed={Boolean(loadError)}
        message={loadError}
        onRetry={() => {
          setLoadError('');
          setLoadSeq((value) => value + 1);
        }}
      />
    );
  }

  return (
    <Guard>
      <div className="app">
        {degraded && auth.user && (
          <div className="net-banner" role="status" aria-live="polite">
            <Icon name="wifiOff" size={14} width={2} />
            <span>网络不稳，已离线可用</span>
            <button className="net-retry" onClick={() => { setLoadError(''); setLoadSeq(v => v + 1); }}>重试</button>
          </div>
        )}
        <div
          className={`screen-frame dir-${navDir}${dragX ? ' dragging' : ''}`}
          key={`${view.name}:${view.id || ''}:${navSeq}`}
          style={dragX ? { transform: `translate3d(${dragX}px, 0, 0)` } : undefined}
          onTouchStart={onSwipeStart}
          onTouchMove={onSwipeMove}
          onTouchEnd={onSwipeEnd}
          onTouchCancel={onSwipeEnd}
        >
        {view.name === 'library' ? (
          <PullToRefresh onRefresh={refreshLibrary}>
          <Library
            recipes={myRecipes}
            query={query}
            onQuery={setQuery}
            tag={tag}
            onTag={setTag}
            onOpen={openDetail}
            onCreate={() => openEditor({ photos: [] })}
            onScan={() => go({ name: 'scan', from: { name: 'library' } }, 'push')}
            offline={offline}
            layout={layout}
            onLongPress={openSheet}
            user={auth.user}
            onProfile={() => goTab('me')}
            searchOpen={searchOpen}
            onCloseSearch={() => setSearchOpen(false)}
            square={squareRecipes}
            onOpenSquare={(id) => openDetail(id, 'square')}
            scope={searchScope}
            onScope={setSearchScope}
            onSearchPick={(id, fromSquare) => openDetail(id, 'search', { square: fromSquare })}
            onSearchSession={(info) => { searchSession.current = info; }}
            onRestored={() => { searchSession.current = null; }}
            restore={searchSession.current}
            restoreSeq={searchRestoreSeq}
            siteConfig={siteConfig}
            onGoSquare={() => goTab('square')}
          />
          </PullToRefresh>
        ) : null}

        {view.name === 'square' ? (
          <PullToRefresh onRefresh={refreshLibrary}>
          <Square
            recipes={squareRecipes}
            myId={myId}
            onOpen={(id) => openDetail(id, 'square')}
            user={auth.user}
            onProfile={() => goTab('me')}
            addedFrom={addedFrom}
            onAdd={addToMine}
            layout={layout}
          />
          </PullToRefresh>
        ) : null}

        {view.name === 'detail' && current ? (
          <Detail
            key={current.id}
            recipe={current}
            square={(view.from === 'square' || view.square) && current.authorId !== myId}
            added={addedFrom.has(current.id)}
            onAddToMine={() => addToMine(current)}
            onNotify={notify}
            onBack={back}
            onEdit={() => openEditor({ ...current, photos: (current.imageIds || []).map((id) => ({ id, key: id })) }, { name: 'detail', id: current.id, from: view.from, square: view.square })}
            onDelete={() => remove(current)}
            onCopy={() => copy(current)}
            onStartTimer={requestTimer}
            onShare={() => setShareFor(current)}
          />
        ) : null}

        {/* 详情页的菜没找到（被删了，或列表还在路上）：给个说明和出口，
            总比整页空白强。 */}
        {view.name === 'detail' && !current ? (
          <div className="empty-fallback">
            <Icon name="info" size={28} />
            <p>{recipes ? '这道菜可能已经被删掉了' : '正在打开…'}</p>
            {recipes ? (
              <button className="btn ghost" onClick={() => go({ name: 'library' }, 'pop')}>回到首页</button>
            ) : null}
          </div>
        ) : null}

        {view.name === 'editor' ? (
          <Editor
            initial={view.initial}
            banner={view.initial.banner}
            warnings={view.initial.warnings}
            rawText={view.initial.rawText}
            leaveGuard={leaveGuard}
            onStartTimer={requestTimer}
            onCancel={() => {
              setNavDir('pop');
              setNavSeq((value) => value + 1);
              setView(view.from || { name: 'library' });
            }}
            onSave={save}
          />
        ) : null}


        {view.name === 'scan' ? (
          <Scan
            leaveGuard={leaveGuard}
            onBack={back}
            onBusy={setScanBusy}
            onParsed={(draft, rawText, warnings, banner) =>
              setView({
                name: 'editor',
                initial: {
                  ...draft,
                  rawText,
                  warnings,
                  banner: banner || (rawText ? '已从照片识别，请核对' : '已整理成菜谱，请核对'),
                },
                from: { name: 'scan' },
              })
            }
          />
        ) : null}

        {view.name === 'points' ? <Points onBack={() => go({ name: 'profile' }, 'pop')} /> : null}

        {view.name === 'admin' ? (
          <Admin user={auth.user} onBack={() => go({ name: 'profile' }, 'pop')} />
        ) : null}

        {view.name === 'profile-edit' ? (
          <ProfileEdit
            user={auth.user}
            onBack={() => go({ name: 'profile' }, 'pop')}
            onSaved={() => {
              refreshAuth();
              go({ name: 'profile' }, 'pop');
              notify('资料已更新');
            }}
          />
        ) : null}

        {view.name === 'settings' ? (
          <Settings
            recipes={recipes}
            onBack={back}
          />
        ) : null}

        {view.name === 'notifications' ? (
          <Notifications
            onBack={() => go({ name: 'profile' }, 'pop')}
            onUnread={setUnread}
          />
        ) : null}

        {view.name === 'share' ? (
          <Share
            user={auth.user}
            stats={auth.stats}
            recipes={recipes}
            onBack={() => go({ name: 'profile' }, 'pop')}
            notify={notify}
          />
        ) : null}

        {view.name === 'profile' ? (
          <Profile
            user={auth.user}
            stats={auth.stats}
            refreshing={refreshing}
            onRefresh={doRefresh}
            recipes={recipes}
            onOpen={openDetail}
            onEditProfile={() => go({ name: 'profile-edit' }, 'push')}
            onAdmin={() => go({ name: 'admin' }, 'push')}
            onPoints={() => go({ name: 'points' }, 'push')}
            onNotifications={() => go({ name: 'notifications' }, 'push')}
            unread={unread}
            onSettings={() => go({ name: 'settings', from: { name: 'profile' } }, 'push')}
            onShare={() => go({ name: 'share' }, 'push')}
            onSignOut={signOut}
            onBack={() => goTab('library')}
          />
        ) : null}

        {view.name === 'detail' && !current ? (
          <div className="empty">
            <h2>这条菜谱不见了</h2>
            <button className="btn primary" onClick={back}>回到首页</button>
          </div>
        ) : null}

        </div>

        {scanBusy || view.name === 'share' ? null : <TabBar active={activeTab} onSelect={goTab} onSearch={openSearch} />}

        <NoticeSheet enabled={Boolean(auth.user)} onSeen={refreshUnread} />
        {/* 活动弹窗：生效期内弹一次，id 变了才再弹；跳转复用详情/广场那套导航。 */}
        <SiteActivity
          enabled={Boolean(auth.user)}
          siteConfig={siteConfig}
          onAction={(act) => {
            const type = (act && act.actionType) || 'none';
            const value = String((act && act.actionValue) || '').trim();
            if (type === 'recipe' && value) openDetail(value, 'library');
            else if (type === 'square') goTab('square');
          }}
        />

        <TimerIndicator hidden={timerOpen} onOpen={() => setTimerOpen(true)} />
        <TimerSheet
          open={timerOpen}
          onClose={() => setTimerOpen(false)}
          pending={pendingTimer}
          onReplace={replaceTimer}
        />

        {shareFor ? (
          <ShareSheet recipe={shareFor} onClose={() => setShareFor(null)} notify={notify} />
        ) : null}

        {sheet ? (
          <Portal>
            <div className="sheet-mask" onClick={() => setSheet(null)} aria-hidden="true" />
            <div className="sheet action-sheet" role="dialog" aria-label="菜谱操作">
              <p className="sheet-title">{sheet.title || '未命名菜谱'}</p>
              <button
                type="button"
                className="sheet-action"
                onClick={async () => {
                  const ok = await copyText(asText(sheet));
                  setSheet(null);
                  notify(ok ? '菜谱文字已复制' : '复制失败，可以长按选中文字');
                }}
              >
                <Icon name="copy" size={17} />
                复制菜谱文字
              </button>
              <button
                type="button"
                className={`sheet-action danger${sheetSure ? ' sure' : ''}`}
                onClick={() => {
                  if (sheetSure) {
                    const target = sheet;
                    setSheet(null);
                    remove(target);
                  } else {
                    setSheetSure(true);
                    setTimeout(() => setSheetSure(false), 3200);
                  }
                }}
              >
                <Icon name="trash" size={17} />
                {sheetSure ? '再点一次，删除这条菜谱' : '删除这条菜谱'}
              </button>
              <button type="button" className="sheet-action cancel" onClick={() => setSheet(null)}>
                取消
              </button>
            </div>
          </Portal>
        ) : null}

        {toast ? <div className="toast" role="status">{toast}</div> : null}
      </div>
    </Guard>
  );
}
