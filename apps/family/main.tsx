import { createRoot } from "react-dom/client";
import { lazy,Suspense,useCallback,useEffect,useState } from "react";
import DesignShell from "../preview/DesignShell.tsx";
import Explore from "../preview/explore/Explore.tsx";
import { catalogSchema,type Catalog } from "../preview/contract.ts";
import type { ExploreProject } from "../../packages/explore/domain.ts";
import { firstHypothesis } from "../../packages/explore/domain.ts";
import { PrivateExploreProvider } from "./provider.tsx";
import { request,projectsPath,type FamilySession,type PrivateList,PrivateAPIError } from "./client.ts";
import "../web/src/style.css";
import "../preview/design-system.css";
import "../preview/explore/explore.css";
import "./private.css";
import "../preview/english/english.css";
import "../preview/english/word-quest.css";
import RecordsSummary from "./RecordsSummary.tsx";
import EnglishRecords from "./EnglishRecords.tsx";
import { worldPath } from "../../packages/world/rules.ts";
const WorldRecords=lazy(()=>import("./WorldRecords.tsx").then(({WorldRecords})=>({default:WorldRecords})));
const ChildGrowth=lazy(()=>import("./GrowthRecords.tsx").then(m=>({default:m.ChildGrowth})));
const ParentGrowth=lazy(()=>import("./GrowthRecords.tsx").then(m=>({default:m.ParentGrowth})));
const WorldEditor=lazy(()=>import("./WorldEditor.tsx"));
const ParentWorldRecords=lazy(()=>import("./WorldRecords.tsx").then(({ParentWorldRecords})=>({default:ParentWorldRecords})));
function ParentLogin({onLogin}:{onLogin:()=>Promise<void>}) {
  const [login,setLogin]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  return <section className="family-access"><h1>家长查看</h1><p>孩子学习不需要账号密码。家长登录后，可以查看过程或允许这台设备继续使用。</p><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError("");try{await request("/access/login",{method:"POST",body:{login,password}});setPassword("");await onLogin();}catch{setError("暂时没有登录成功，请检查账号、密码和连接。多次尝试后需要稍等。");}finally{setBusy(false);}}}><label>家长账号<input autoComplete="username" value={login} onChange={e=>setLogin(e.target.value)} maxLength={64} required/></label><label>家长密码<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} maxLength={128} required/></label><button disabled={busy}>家长登录</button>{error&&<p role="alert">{error}</p>}</form><p>密码由家长亲自设置；没有预设密码或第二个 PIN。首次设置通过本机管理工具完成，密码不会写入 GitHub。</p></section>;
}
function ParentProject({project,session,learner,onRefresh}:{project:ExploreProject;session:FamilySession;learner:string;onRefresh:()=>Promise<void>}) {
  const [comment,setComment]=useState(""),[message,setMessage]=useState("");const first=firstHypothesis(project);
  return <article className="parent-project"><h3>{project.question}</h3><p>当前节奏：{({pending:"刚提出",active:"正在探索",paused:"先放一放",uncertain:"暂时不知道",finished:"有了发现",archived:"已归档"})[project.status]}</p><blockquote><b>最初的想法</b><p>{first&&"text" in first.detail?first.detail.text:"孩子还没有留下首猜。家长不能代填。"}</p></blockquote><ol>{project.events.map(e=><li key={e.eventId}><time>{new Date(e.recordedAt).toLocaleString("zh-CN")}</time><span>{e.actor==="parent"?"家长建议":"孩子记录"}{"assistance" in e.detail&&e.detail.assistance!=="none"?`（${e.detail.assistance==="ai"?"参考 AI":"有家长帮助"}）`:""}</span>{"text" in e.detail&&<p>{e.detail.text}</p>}{e.detail.kind==="evidence_added"&&<p>来源：{e.detail.source}；解释：{e.detail.inference||"尚未写解释"}</p>}{"artifactIds" in e.detail&&e.detail.artifactIds.map(id=><a key={id} href={"/private-api/v1/parent/learners/"+learner+"/media/"+id} target="_blank" rel="noreferrer">查看私有素材</a>)}</li>)}</ol><form onSubmit={async e=>{e.preventDefault();try{await request(projectsPath(session,learner)+"/"+project.projectId+"/events",{method:"POST",session,body:{requestId:crypto.randomUUID(),expectedRevision:project.revision,detail:{kind:"parent_feedback",text:comment}}});setComment("");setMessage("建议已保存，并明确标为家长来源。");await onRefresh();}catch{setMessage("建议未保存，请核对最新过程后重试。");}}}><label htmlFor={"parent-comment-"+project.projectId}>给孩子一个开放的问题</label><textarea id={"parent-comment-"+project.projectId} value={comment} onChange={e=>setComment(e.target.value)} maxLength={2400}/><button disabled={!comment.trim()}>留下家长建议</button></form>{message&&<p role="status">{message}</p>}</article>;
}
function ParentDashboard({session,refresh,onDenied}:{session:FamilySession;refresh:()=>Promise<void>;onDenied:()=>void}) {
  const [learner,setLearner]=useState(session.learners[0]?.id??""),[projects,setProjects]=useState<ExploreProject[]>([]),[deleted,setDeleted]=useState<ExploreProject[]>([]),[message,setMessage]=useState(""),[password,setPassword]=useState(""),[newPassword,setNewPassword]=useState(""),[confirmation,setConfirmation]=useState("");
  const load=async()=>{if(!learner)return;const [r,d]=await Promise.all([request<PrivateList>(projectsPath(session,learner),{session}),request<PrivateList>("/parent/learners/"+learner+"/deleted",{session})]);setProjects(r.projects);setDeleted(d.projects);};
  useEffect(()=>{void load().catch(e=>{if(e instanceof PrivateAPIError&&[401,403].includes(e.status))onDenied();else setMessage("回顾暂时未能读出，请稍后重试。");});return()=>{setProjects([]);setDeleted([]);};},[learner]);
  return <section className="parent-view"><header><h1>看看想法怎样慢慢长出来</h1><p>看首猜、证据和改变，不给创造力打分。暂停或暂时不知道，也是有效的过程。</p><label>查看谁的过程<select value={learner} onChange={e=>setLearner(e.target.value)}>{session.learners.map(l=><option key={l.id} value={l.id}>{l.label}</option>)}</select></label></header><div className="parent-actions"><button onClick={async()=>{await request("/parent/enroll",{method:"POST",body:{learnerId:learner},session});setMessage("这台设备已获允许，孩子下次可直接进入。");await refresh();}}>允许这台设备学习</button><button onClick={async()=>{await request("/access/logout",{method:"POST",body:{},session});await refresh();}}>退出家长查看</button><a href="/explore">回到探索</a></div>{message&&<p role="status">{message}</p>}<Suspense fallback={null}><ParentGrowth key={"growth-"+learner} session={session} learner={learner} onDenied={onDenied}/><WorldEditor session={session} onDenied={onDenied}/><ParentWorldRecords key={learner} learner={learner} session={session} onDenied={onDenied}/></Suspense><RecordsSummary session={session} learner={learner} onDenied={onDenied}/><section className="weekly-review"><h2>一起聊一聊就好</h2><p>本周最想知道什么？哪一处想法被证据改变？下次准备怎么试？</p><p>不用填每日总结，也不比较连续天数。</p></section>{projects.length?projects.map(p=><ParentProject key={p.projectId} project={p} session={session} learner={learner} onRefresh={load}/>):<p>还没有探索记录。可以先让孩子留下一句好奇。</p>}<details><summary>已删除的项目（{deleted.length}）</summary>{deleted.map(p=><article key={p.projectId}><h3>{p.question}</h3><button onClick={async()=>{await request(projectsPath(session,learner)+"/"+p.projectId+"/visibility",{method:"POST",session,body:{requestId:crypto.randomUUID(),expectedRevision:p.revision,deleted:false}});await load();}}>恢复这个项目</button></article>)}<p>删除后设备无法打开项目或素材。保留的历史用于家长恢复；旧备份仍可能含删除前的版本。</p></details><details><summary>家庭备份与设备管理</summary><form onSubmit={async e=>{e.preventDefault();try{const r=await fetch("/private-api/v1/parent/backup",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json","x-csrf-token":session.csrf,"x-klh-role":"parent"},body:JSON.stringify({password})});setPassword("");if(!r.ok)throw Error();const url=URL.createObjectURL(await r.blob()),a=document.createElement("a");a.href=url;a.download="learning-home.klhbackup";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);setMessage("加密备份已下载。恢复时需要备份当时的家长密码，请妥善保管。");}catch{setMessage("备份没有完成，请核对当前家长密码后再试。");}}}><p>使用你现有的家长密码加密，不另设账户或 PIN。密码修改前的备份仍需要原密码。</p><label>当前家长密码<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button>下载加密家庭备份</button></form><button onClick={async()=>{if(confirm("撤销全部已授权学习设备？家长需要重新允许这些设备。")){await request("/parent/revoke-devices",{method:"POST",body:{},session});await refresh();}}}>撤销学习设备授权</button><form onSubmit={async e=>{e.preventDefault();if(newPassword!==confirmation){setMessage("两次新密码不一致。");return;}try{await request("/parent/password",{method:"POST",body:{password:newPassword},session});setNewPassword("");setConfirmation("");await refresh();}catch{setMessage("密码未修改。请使用至少 15 个字符的长密码或短句。");}}}><label>新家长密码<input type="password" autoComplete="new-password" minLength={15} maxLength={128} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required/></label><label>再输入一次新密码<input type="password" autoComplete="new-password" value={confirmation} onChange={e=>setConfirmation(e.target.value)} required/></label><button>修改密码并撤销全部会话</button></form></details></section>;
}
function App() {
  const [route,setRoute]=useState(location.pathname+location.search),[child,setChild]=useState<FamilySession|null>(null),[parent,setParent]=useState<FamilySession|null>(null),[loaded,setLoaded]=useState(false),[configured,setConfigured]=useState(true),[catalog,setCatalog]=useState<Catalog|null>(null),[error,setError]=useState("");
  const denied=useCallback(()=>{setChild(null);setParent(null);setError("设备或家长权限已失效，已遮蔽私人内容。请由家长重新允许。");},[]);
  const refresh=async()=>{
    const [c,p,s]=await Promise.all([request<FamilySession>("/access/child").catch(()=>null),request<FamilySession>("/access/parent").catch(()=>null),request<{configured:boolean}>("/access/status")]);
    setChild(c);setParent(p);setConfigured(s.configured);setLoaded(true);
  };
  useEffect(()=>{void refresh().catch(()=>setError("暂时连接不上家园，请检查连接后重新打开。"));fetch("/preview-api/v1/catalog",{cache:"no-store"}).then(r=>r.json()).then(v=>setCatalog(catalogSchema.parse(v))).catch(()=>setError("数学来源目录暂不可用，不能关联不确定的课程。"));},[]);
  useEffect(()=>{
    const update=()=>setRoute(location.pathname+location.search),click=(e:MouseEvent)=>{if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;const a=(e.target as Element).closest("a");if(!a||a.target||a.download)return;const u=new URL(a.href);if(u.origin!==location.origin||(!u.pathname.startsWith("/explore")&&u.pathname!=="/parent"))return;e.preventDefault();history.pushState(null,"",u.pathname+u.search);update();window.scrollTo(0,0);};
    addEventListener("popstate",update);document.addEventListener("click",click);return()=>{removeEventListener("popstate",update);document.removeEventListener("click",click);};
  },[]);
  useEffect(()=>{
    if(!(route.startsWith("/parent")?parent:child))return;let active=true;
    const verify=async()=>{try{const r=await fetch("/private-api/v1/access/"+(route.startsWith("/parent")?"parent":"child"),{credentials:"same-origin",cache:"no-store"});if(!r.ok&&active)denied();}catch{if(active)denied();}};
    const timer=setInterval(()=>void verify(),5000);return()=>{active=false;clearInterval(timer);};
  },[!!child,!!parent,route.startsWith("/parent"),denied]);
  const mode=!(child??parent)?"family-content":(child??parent)?.synthetic?"synthetic-private":"private";
  if(location.pathname==="/growth") return <DesignShell recordMode={mode}>
    <main id="main-content" className="reading-area" tabIndex={-1}>
      <Suspense fallback={<p role="status">正在打开蛋仔家园…</p>}>
        <ChildGrowth key={child?.learners[0]?.id ?? "preview"} session={child} onDenied={denied}/>
      </Suspense>
    </main>
  </DesignShell>;
  if(worldPath(location.pathname)) return <DesignShell recordMode={mode}>
    <main id="main-content" className="reading-area" tabIndex={-1}>
      <Suspense fallback={<p role="status">打开认识世界…</p>}>
        <WorldRecords path={location.pathname} session={child} onDenied={denied}/>
      </Suspense>
    </main>
  </DesignShell>;
  return <DesignShell recordMode={mode}><main id="main-content" className={route.startsWith("/subjects/english")?"reading-area english-area":undefined} tabIndex={-1}>{!route.startsWith("/subjects/english")&&<div className="family-toolbar"><a href="/subjects/english">英语天地</a><a href="/explore">探索与创造</a><a href="/parent">家长查看</a>{child&&<span>这台设备已获家长允许</span>}</div>}{error&&<p role="alert">{error}</p>}{!loaded?<p role="status">正在确认这台设备…</p>:!configured?<section className="family-access"><h1>先由家长设置一次</h1><p>本环境尚未设置家长密码。请使用本机管理工具亲自设置；孩子不需要注册。</p></section>:route.startsWith("/parent")?parent?<ParentDashboard session={parent} refresh={refresh} onDenied={denied}/>:<ParentLogin onLogin={refresh}/>:route.startsWith("/subjects/english")&&child?<EnglishRecords session={child} onDenied={denied}/>:child&&catalog?<PrivateExploreProvider session={child} onDenied={denied}><Explore catalog={catalog}/></PrivateExploreProvider>:<section className="family-access"><h1>请家长允许这台设备</h1><p>只需家长在这台设备上登录一次并允许使用，孩子以后可以直接打开。</p><a className="explore-primary" href="/parent">请家长来设置</a><p>这不会给孩子新建账号或密码。</p></section>}</main></DesignShell>;
}
createRoot(document.getElementById("root")!).render(<App/>);
