import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { LockKeyhole, ShieldCheck, X } from 'lucide-react';
import type { LibraryBook, ReaderTheme } from '../types';
import { getOwnerStatus, ownerPost, type OwnerStatus } from '../lib/owner';
import NovelMasterEditor, { type NovelMasterActions } from './NovelMasterEditor';
import './master-controls.css';

interface Props {
  book: LibraryBook;
  theme: ReaderTheme;
  libraryTags: string[];
  actions: NovelMasterActions;
  onClose: () => void;
}

/** A scoped UI for an existing Owner grant, not a new authorisation boundary.
 * Every operation still calls the same App handlers and server checks. */
export default function NovelMasterDialog({book,theme,libraryTags,actions,onClose}: Props) {
  const [status,setStatus] = useState<OwnerStatus|null>(null);
  const [verified,setVerified] = useState(false);
  const [password,setPassword] = useState('');
  const [error,setError] = useState('');
  const [checking,setChecking] = useState(false);
  const [editing,setEditing] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const active = useRef(false);
  const closeRef = useRef(onClose);
  const busyRef = useRef(false);
  closeRef.current=onClose;
  busyRef.current=checking||editing;
  useEffect(()=>{
    active.current=true;
    let live=true;
    void getOwnerStatus().then(value=>{if(live)setStatus(value);})
      .catch(reason=>{if(live)setError(reason instanceof Error?reason.message:String(reason));});
    const oldFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    panel.current?.querySelector<HTMLElement>('[data-owner-close]')?.focus();
    const keydown=(event:KeyboardEvent)=>{
      // Existing confirmation dialogs take precedence over this editor.
      if(document.querySelector('.app-dialog-overlay, .owner-dialog-shade:not(.novel-owner-shade)'))return;
      if(event.key==='Escape'&&!busyRef.current){event.preventDefault();closeRef.current();return;}
      if(event.key!=='Tab'||!panel.current)return;
      const nodes=Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')).filter(node=>node.getClientRects().length>0);
      if(!nodes.length)return;
      const focus=document.activeElement;
      if(event.shiftKey&&(focus===nodes[0]||!panel.current.contains(focus))){event.preventDefault();nodes.at(-1)?.focus();}
      else if(!event.shiftKey&&(focus===nodes.at(-1)||!panel.current.contains(focus))){event.preventDefault();nodes[0].focus();}
    };
    document.addEventListener('keydown',keydown);
    return ()=>{live=false;active.current=false;document.removeEventListener('keydown',keydown);document.body.style.overflow=oldOverflow;oldFocus?.focus();};
  },[]);
  useEffect(()=>{
    if(!verified||!status?.expiresAt)return;
    const timer=window.setTimeout(()=>{setVerified(false);setError('Owner access expired. Enter your passphrase again.');},Math.max(0,status.expiresAt-Date.now()));
    return ()=>window.clearTimeout(timer);
  },[verified,status?.expiresAt]);
  async function unlock(event:FormEvent){
    event.preventDefault();
    if(checking||password.length<16||!status?.configured)return;
    const supplied=password;setPassword('');setChecking(true);setError('');
    try{
      const result=await ownerPost('unlock',supplied);
      if(!result.unlocked||!result.expiresAt||result.expiresAt<=Date.now())throw Error('Owner access was not granted.');
      if(active.current){setStatus(result);setVerified(true);}
    }catch(reason){if(active.current)setError(reason instanceof Error?reason.message:String(reason));}
    finally{if(active.current)setChecking(false);}
  }
  return createPortal(<div className={'owner-dialog-shade novel-owner-shade theme-'+theme}>
    <section ref={panel} className={'owner-dialog novel-owner-dialog'+(verified?' is-unlocked':'')} role="dialog" aria-modal="true" aria-labelledby="novel-owner-title">
      <button type="button" data-owner-close className="owner-close icon-button" aria-label="Close novel master controls" disabled={checking||editing} onClick={onClose}><X size={19}/></button>
      <div className="owner-dialog-icon"><LockKeyhole size={22}/></div>
      <span className="section-overline">PROTECTED OWNER OPERATION</span>
      <h2 id="novel-owner-title">Novel master controls</h2>
      <p className="owner-target">{book.title}</p>
      {!verified&&<p className="owner-description">Enter your Owner passphrase to manage this novel. Your existing Hugging Face owner session is required.</p>}
      {!status&&!error&&<p role="status">Checking owner access…</p>}
      {status&&!status.configured&&<p className="owner-warning" role="alert">Owner mode is not configured or unavailable. No edits are permitted.</p>}
      {status?.configured&&!verified&&<form className="owner-unlock-form" onSubmit={event=>void unlock(event)}>
        <label htmlFor="novel-owner-password">Owner passphrase</label>
        <input id="novel-owner-password" type="password" autoComplete="off" maxLength={256} value={password} onChange={event=>setPassword(event.target.value)}/>
        <button type="submit" className="primary-button" disabled={checking||password.length<16}><ShieldCheck size={16}/>{checking?'Verifying…':'Unlock novel controls'}</button>
      </form>}
      {error&&<p className="owner-error" role="alert">{error}</p>}
      {verified&&<div className={'master-controls novel-master-panel theme-'+theme}>
        <p className="master-unlocked"><ShieldCheck size={16}/> Owner access verified · Selected novel only</p>
        <NovelMasterEditor {...actions} book={book} libraryTags={libraryTags} duplicate={false} standalone
          onBusyChange={setEditing} onAccessExpired={()=>{setVerified(false);setError('Owner access expired or was denied. Enter your passphrase again.');}}
          onDeleteNovel={async id=>{await actions.onDeleteNovel(id);onClose();}}/>
      </div>}
    </section>
  </div>,document.body);
}
