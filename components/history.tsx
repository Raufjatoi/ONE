import { useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import type { Conversation } from "@/lib/preview";
import { legacyChats, type historyStore } from "@/lib/storage";

type Store = ReturnType<typeof historyStore>;

export function ChatActions({chat,store,onChange}:{
  chat: Conversation; store: Store; onChange:(title:string|null)=>void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [remove,setRemove] = useState(false);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  function open(deleting:boolean) {
    setRemove(deleting);
    setFailed(false);
    modal.current?.showModal();
  }
  return <>
    <button className="text-button" aria-label="Rename conversation" onClick={()=>open(false)}><Pencil size={15}/></button>
    <button className="text-button" aria-label="Delete conversation" onClick={()=>open(true)}><Trash2 size={15}/></button>
    <dialog ref={modal} className="chat-dialog" aria-labelledby="dialog-title">
      <form key={String(remove)} onSubmit={async e=>{
        e.preventDefault();
        const title = remove ? null : String(new FormData(e.currentTarget).get("title")).trim();
        if (title==="") return;
        setBusy(true);
        const ok = await store.manage(chat.id,title).catch(()=>false);
        setBusy(false);
        if (!ok) return setFailed(true);
        modal.current?.close();
        onChange(title);
      }}>
        <h2 id="dialog-title">{remove?"Delete conversation?":"Rename conversation"}</h2>
        {remove ? <p>All messages in this conversation will be permanently deleted.</p> :
          <input aria-label="Conversation title" required name="title" maxLength={120} defaultValue={chat.title}/>}
        {failed && <p role="alert">Could not save this change. Check your connection.</p>}
        <div className="reply-actions">
          <button type="button" disabled={busy} onClick={()=>modal.current?.close()}>Cancel</button>
          <button disabled={busy} className="new-chat">{remove?"Delete":"Save"}</button>
        </div>
      </form>
    </dialog>
  </>;
}

export function LegacyImport({store,email}: {store:Store;email:string}) {
  const [list,setList] = useState<Conversation[]>([]);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  function inspect() {
    try {
      const chats=legacyChats();
      setList(chats);
      setMessage(chats.length ? "Choose only your own conversations to copy to " + email + ". Originals stay on this device." : "No previous conversations found on this device.");
    } catch { setMessage("Could not read local conversations."); }
  }
  return <div className="setting-row legacy">
    <div><h2>Previous local history</h2><p>Review chats saved on this browser before copying them to your account.</p></div>
    <button className="text-button" onClick={inspect}>Review local chats</button>
    {message && <p role="status">{message}</p>}
    {list.map(c=><button key={c.id} disabled={busy} className="history-item" onClick={async()=>{
      setBusy(true);
      try {
        if (await store.import(c)) location.replace("/");
        else setMessage("This conversation already exists. No changes made.");
      } catch { setMessage("Import failed. The original is unchanged."); }
      finally {setBusy(false);}
    }}>Copy “{c.title}”</button>)}
  </div>;
}
