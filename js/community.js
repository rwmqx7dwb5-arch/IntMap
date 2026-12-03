/* ============================================================================
 *  IntMap · Community feed  (#R168)
 * ----------------------------------------------------------------------------
 *  The community feed renderer and its list wiring, plus the comment/vote/report mutations.
 *  The filter and compose state it drives stays declared in index.html and is written through
 *  the host, so index.html and this module always read the same live values.
 *
 *  Moved VERBATIM out of the index.html DOMContentLoaded closure: the only edit is that free
 *  references to closure variables became HOST.<member> reads (Architecture.md §3.1). The
 *  extraction was done by script and reversed byte-for-byte against the original text.
 * ==========================================================================*/
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */

export function community(HOST){
  const GE=()=>IntMapGeoEngine;   /* (#R178) the renderer, through the contract — never the raw handle */
  /* (#R170) "Is it safe to addSource/addLayer right now?" — the app-wide predicate declared in index.html.
     A function DECLARATION so nested closures above this line can call it (no TDZ). Falls back to the old
     isStyleLoaded() test only if the host is somehow absent. */
  function _imCanDraw(){ try{ return !!HOST.canDraw(); }catch(_){ try{ return !!GE().ready(); }catch(__){ return false; } } }
  function openImageLightbox(src){
    const old=document.getElementById('img-lightbox'); if(old) old.remove();
    const lb=document.createElement('div'); lb.id='img-lightbox';
    const im=document.createElement('img'); im.src=src; im.alt=IntMapLang.t(HOST.lang,'Enlarged image','拡大画像'); lb.appendChild(im);
    /* (a11y-shared-dialog) a registered dialog: Escape and a press anywhere on it close it (it is all
       «tap to dismiss», cursor:zoom-out), focus goes back to the thumbnail — js/dialog.js. The keydown
       listener this used to add was never removed when the lightbox was closed by a click. */
    window.IntMapDialog.open(lb,{ label:im.alt, backdrop:'any' });
  }

  function renderCommunity(){
    const cont=document.getElementById('community-feed');
    if(_imCanDraw()) HOST.setupCommunityLayer();
    const jp=HOST.lang==='jp';
    const sortBtn=(k,lbl)=>`<button data-sort="${k}" class="${HOST.communitySort===k?'active':''}">${lbl}</button>`;
    const catChip=(id,lbl,color)=>`<button class="comm-cat-chip ${HOST.commCatFilter===id?'active':''}" data-catf="${id}" style="--cc:${color}">${lbl}</button>`;
    const loginHint = HOST.user ? '' : `<div class="empty-msg" style="padding:10px 16px;">${IntMapLang.t(HOST.lang,'Log in to post, comment and vote.','投稿・コメント・投票するにはログインしてください。','Zum Posten, Kommentieren und Abstimmen anmelden.','Войдите, чтобы публиковать, комментировать и голосовать.','Inicie sesión para publicar, comentar y votar.')}</div>`;
    /* New post + Hot/New/Top are a STICKY BOTTOM bar, always visible while the feed scrolls (#27). */
    cont.innerHTML=`<div class="comm-scroll" id="comm-scroll">
        <div class="comm-filters">
          <div class="comm-search"><span>${icon('search')}</span><input type="text" id="comm-search" placeholder="${HOST.t('commSearchPh')}" value="${HOST.escapeHtml(HOST.commSearch)}"></div>
          <button class="comm-inview ${HOST.commInView?'active':''}" id="comm-inview" title="${IntMapLang.t(HOST.lang,'Only posts in the current map view','地図の表示範囲内の投稿だけ','Nur Beiträge im aktuellen Kartenausschnitt','Только записи в текущей области карты','Sólo publicaciones en la vista actual del mapa')}">${icon('compass')} ${HOST.t('commInView')}</button>
        </div>
        <div class="comm-cat-row">
          ${catChip('all',HOST.t('commCatAll'),'var(--primary-color)')}
          ${HOST.COMM_CATEGORIES.map(c=>catChip(HOST.escapeHtml(c.id),icon(c.icon)+' '+HOST.escapeHtml(HOST.commCatLabel(c.id)),HOST.escapeHtml(c.color))).join('')}
        </div>${loginHint}
        <div id="comm-list"></div>
      </div>
      <div class="comm-toolbar comm-toolbar-bottom">
        <button class="comm-add-btn" id="comm-add-btn">${HOST.t('commAdd')}</button>
        <div class="comm-sort">${sortBtn('hot',HOST.t('commSortHot'))}${sortBtn('new',HOST.t('commSortNew'))}${sortBtn('top',HOST.t('commSortTop'))}</div>
      </div>`;
    /* Toolbar wiring (rebuilds list on change — search updates list only, so its input keeps focus). */
    document.getElementById('comm-add-btn').onclick=()=>{
      if(!HOST.requireLogin()) return;
      /* (#R16) "コミュニティで投稿するときは、まず初めに場所を選ばせろ" — pick the location on the map FIRST.
         Arm a one-shot map tap (the communityAddArmed handler opens the composer at the tapped point); on
         mobile collapse the sheet so the map is reachable, and guide with a toast. */
      HOST.pendingPostLoc=null; HOST.communityAddArmed=true;
      try{ if(window.IntMapDevice.compact() && window.__setDetent) window.__setDetent('peek',true); }catch(_){}   /* (#R107) 'mini' disabled → collapse to 'peek' (still frees the map) */
      HOST.imToast(IntMapLang.t(HOST.lang,'Tap the map to choose where to post','地図をタップして投稿する場所を選んでください','Tippe auf die Karte, um den Ort des Beitrags zu wählen','Коснитесь карты, чтобы выбрать место публикации','Toca el mapa para elegir dónde publicar'));
    };
    cont.querySelectorAll('.comm-sort button').forEach(b=>b.onclick=()=>{ HOST.communitySort=b.dataset.sort; renderCommunity(); });
    cont.querySelectorAll('.comm-cat-chip').forEach(b=>b.onclick=()=>{ HOST.commCatFilter=b.dataset.catf; renderCommunity(); });
    document.getElementById('comm-inview').onclick=()=>{ HOST.commInView=!HOST.commInView; renderCommunity(); };
    const si=document.getElementById('comm-search');
    if(si) si.addEventListener('input',()=>{ HOST.commSearch=si.value; clearTimeout(renderCommunity._st); renderCommunity._st=setTimeout(HOST.renderCommList,160); });
    HOST.renderCommList();
  }

  const _findComment=(cid)=>{ for(const p of HOST.communityPosts){ const c=(p.comments||[]).find(x=>x.id===cid); if(c) return c; } return null; };

  /* Per-card event wiring (run after every list render). */
  function wireCommList(cont){
    /* (#R171) camera through IntMapGeoEngine — this file no longer names the renderer. */
    const _fly=(lng,lat)=>{ try{ const E=IntMapGeoEngine; if(E) E.camera.flyTo({center:[lng,lat],zoom:5,speed:1.2}); }catch(_){} };
    cont.querySelectorAll('.comm-post-loc').forEach(el=>el.onclick=()=>_fly(+el.dataset.lng,+el.dataset.lat));
    cont.querySelectorAll('.locate-btn').forEach(b=>b.onclick=()=>{ const p=HOST.communityPosts.find(p=>p.id===b.dataset.id); if(p) _fly(p.lng,p.lat); });
    cont.querySelectorAll('.cmt-toggle').forEach(b=>b.onclick=()=>{ const id=b.dataset.id; HOST.commCollapsed[id]=!HOST.commCollapsed[id]; const w=cont.querySelector(`[data-cwrap="${id}"]`); if(w) w.classList.toggle('collapsed',!!HOST.commCollapsed[id]); });
    cont.querySelectorAll('.comm-post-img').forEach(im=>im.onclick=()=>openImageLightbox(im.src));
    cont.querySelectorAll('.vote-btn').forEach(b=>b.onclick=async()=>{
      if(!HOST.requireLogin()) return; const p=HOST.communityPosts.find(p=>p.id===b.dataset.id); if(!p) return;
      try{ await cmVote(p.id,!p.voted); }catch(e){ HOST.imToast((e&&e.message)||'Vote failed'); return; } await HOST.loadCommunity();
    });
    cont.querySelectorAll('.edit-btn').forEach(b=>b.onclick=()=>{ const p=HOST.communityPosts.find(p=>p.id===b.dataset.id); if(p) HOST.openComposeModal(p); });
    cont.querySelectorAll('.del-btn').forEach(b=>b.onclick=async()=>{
      if(!confirm(IntMapLang.t(HOST.lang,'Delete this post?','この投稿を削除しますか？','Diesen Beitrag löschen?','Удалить эту публикацию?','¿Eliminar esta publicación?'))) return;
      try{ await cmDelete(b.dataset.id); }catch(e){ HOST.imToast((e&&e.message)||'Delete failed'); return; } await HOST.loadCommunity();
    });
    cont.querySelectorAll('.report-btn').forEach(b=>b.onclick=async()=>{
      if(!HOST.requireLogin()) return;
      if(!confirm(IntMapLang.t(HOST.lang,'Report this post as inappropriate?','この投稿を不適切として通報しますか？','Diesen Beitrag als unangemessen melden?','Пожаловаться на эту публикацию?','¿Denunciar esta publicación como inapropiada?'))) return;
      try{ await cmReport(b.dataset.id); HOST.imToast(IntMapLang.t(HOST.lang,'Reported. Thank you.','通報しました。ご協力ありがとうございます。','Gemeldet. Danke.','Жалоба отправлена. Спасибо.','Denunciado. Gracias.')); }catch(e){ HOST.imToast((e&&e.message)||'Report failed'); }
    });
    /* Add comment / reply */
    const submitComment=async(b)=>{
      if(!HOST.requireLogin()) return; const input=b.previousElementSibling, txt=input.value.trim(); if(!txt) return;
      const pid=b.dataset.pid, parent=(HOST.replyingTo&&HOST.replyingTo.pid===pid)?HOST.replyingTo.cid:null;
      input.value=''; HOST.replyingTo=null;
      try{ await cmComment(pid,txt,parent); }catch(e){ HOST.imToast((e&&e.message)||'Comment failed'); return; } await HOST.loadCommunity();
    };
    cont.querySelectorAll('.comm-comment-add button').forEach(b=>b.onclick=()=>submitComment(b));
    cont.querySelectorAll('.comm-comment-add input').forEach(inp=>inp.addEventListener('keydown',e=>{ if(e.key==='Enter') inp.nextElementSibling.click(); }));
    /* Reply: focus this post's comment box and remember the parent comment. */
    cont.querySelectorAll('.creply-btn').forEach(b=>b.onclick=()=>{
      const pid=b.dataset.pid, cid=b.dataset.cid, c=_findComment(cid);
      HOST.replyingTo={pid,cid};
      const box=cont.querySelector(`.comm-comment-add input[data-pid="${pid}"]`);
      if(box){ box.placeholder=(IntMapLang.t(HOST.lang,'Reply to ','返信: ','Antwort an ','Ответ: ','Responder a '))+(c?c.author:'')+' …'; box.focus(); }
    });
    /* Comment upvote */
    cont.querySelectorAll('.cvote-btn').forEach(b=>b.onclick=async()=>{
      if(!HOST.requireLogin()) return; const c=_findComment(b.dataset.cid); if(!c) return;
      try{ await cmVoteComment(c.id,!c.voted); }catch(e){ HOST.imToast((e&&e.message)||'Vote failed'); return; } await HOST.loadCommunity();
    });
    /* Comment edit (inline prompt) */
    cont.querySelectorAll('.cedit-btn').forEach(b=>b.onclick=async()=>{
      const c=_findComment(b.dataset.cid); if(!c) return;
      const v=prompt(IntMapLang.t(HOST.lang,'Edit comment','コメントを編集','Kommentar bearbeiten','Изменить комментарий','Editar comentario'),c.text); if(v==null) return;
      const nv=v.trim(); if(!nv||nv===c.text) return;
      try{ await cmEditComment(c.id,nv); }catch(e){ HOST.imToast((e&&e.message)||'Edit failed'); return; } await HOST.loadCommunity();
    });
    /* Comment delete */
    cont.querySelectorAll('.cdel-btn').forEach(b=>b.onclick=async()=>{
      if(!confirm(IntMapLang.t(HOST.lang,'Delete this comment?','このコメントを削除しますか？','Diesen Kommentar löschen?','Удалить этот комментарий?','¿Eliminar este comentario?'))) return;
      try{ await cmDeleteComment(b.dataset.cid); }catch(e){ HOST.imToast((e&&e.message)||'Delete failed'); return; } await HOST.loadCommunity();
    });
  }

  async function cmComment(postId,text,parentId){
    const row={ post_id:postId, user_id:HOST.user.id, author_name:HOST.user.name, body:text };
    if(parentId && HOST.commCaps&&HOST.commCaps.threads) row.parent_id=parentId;
    let {error}=await HOST.DB.from('community_comments').insert(row);
    if(error && row.parent_id){ delete row.parent_id; ({error}=await HOST.DB.from('community_comments').insert(row)); }
    if(error) throw error;
  }

  async function cmEditComment(id,text){
    const patch={ body:text };
    if(HOST.commCaps&&HOST.commCaps.edited) patch.edited_at=new Date().toISOString();
    const {error}=await HOST.DB.from('community_comments').update(patch).eq('id',id); if(error) throw error;
  }

  async function cmDeleteComment(id){ const {error}=await HOST.DB.from('community_comments').delete().eq('id',id); if(error) throw error; }

  async function cmVoteComment(id,on){
    if(on){ const {error}=await HOST.DB.from('community_comment_votes').insert({ comment_id:id, user_id:HOST.user.id }); if(error && error.code!=='23505') throw error; }
    else { const {error}=await HOST.DB.from('community_comment_votes').delete().eq('comment_id',id).eq('user_id',HOST.user.id); if(error) throw error; }
  }

  async function cmVote(postId,on){
    if(on){ const {error}=await HOST.DB.from('community_votes').insert({ post_id:postId, user_id:HOST.user.id }); if(error && error.code!=='23505') throw error; }
    else { const {error}=await HOST.DB.from('community_votes').delete().eq('post_id',postId).eq('user_id',HOST.user.id); if(error) throw error; }
  }

  async function cmDelete(postId){ const {error}=await HOST.DB.from('community_posts').delete().eq('id',postId); if(error) throw error; }

  async function cmReport(postId){ const {error}=await HOST.DB.from('community_reports').insert({ post_id:postId, user_id:HOST.user.id }); if(error && error.code!=='23505') throw error; }

  /* The names index.html still calls: it keeps a hoisted shim for each (#R168). */
  return { renderCommunity, wireCommList };
}
