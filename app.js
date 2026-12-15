
'use strict';
const $ = id => document.getElementById(id);
const values = value => Object.values(value ?? {});
const key = value => value == null ? '' : String(value);
const plain = value => key(value).replace(/<\/?color(?:=[^>]+)?>/gi, '').replace(/\\n/g, '\n');
const normalized = value => plain(value).normalize('NFKC').toLocaleLowerCase('ja');
const terminal = id => ['', '0', 'finish'].includes(id);
const el = (name, text, className) => {
  const element = document.createElement(name);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

function displayText(text, gender = $('gender').value) {
  if (!gender || !/\{[MF]#/.test(text)) return text;
  return text.replace(/^#/, '').replace(/\{([MF])#([^{}]*)\}/g,
    (_, variant, phrase) => variant === gender ? phrase : '');
}

// イベント連動の世界任務を同じ催しの目次にまとめる。
const events = new Map(Object.entries({
  "10261": "カチャカチャ大作戦",
  "10262": "カチャカチャ大作戦",
  "10263": "カチャカチャ大作戦",
  "10264": "カチャカチャ大作戦",
  "10229": "波と岩礁の邂逅",
  "10236": "波と岩礁の邂逅",
  "10237": "波と岩礁の邂逅",
  "70131": "全域防衛・不当なる裁きへの叛逆",
  "70132": "全域防衛・不当なる裁きへの叛逆",
  "70133": "全域防衛・不当なる裁きへの叛逆",
  "70134": "全域防衛・不当なる裁きへの叛逆",
  "70135": "全域防衛・不当なる裁きへの叛逆",
  "70136": "全域防衛・不当なる裁きへの叛逆",
  "70137": "全域防衛・不当なる裁きへの叛逆",
  "70138": "全域防衛・不当なる裁きへの叛逆",
  "76509": "巡月演習",
  "76510": "巡月演習",
  "76500": "ナシャタウンのアルバム関連",
  "76507": "ナシャタウンのアルバム関連",
  "76511": "ナシャタウンの大会関連",
  "76512": "ナシャタウンの大会関連",
  "76680": "拠点防衛関連",
  "10249": "空想の友と巡る旅",
  "10250": "空想の友と巡る旅",
  "10251": "空想の友と巡る旅",
  "10268": "天を翔ける玉輪の軌跡",
  "10269": "天を翔ける玉輪の軌跡",
  "10270": "天を翔ける玉輪の軌跡",
  "10271": "帰夏！映影？千霊祭！",
  "10272": "帰夏！映影？千霊祭！",
  "10273": "帰夏！映影？千霊祭！",
  "10290": "風の歌と花の名",
  "10291": "風の歌と花の名",
  "10292": "風の歌と花の名"
}));
const categories = ['魔神任務','世界任務','期間限定イベント','その他'];
function classify(info) {
  if (events.has(key(info?.id)) || info?.type === 'eq') return categories[2];
  if (info?.type === 'aq') return categories[0];
  if (info?.type === 'wq') return categories[1];
  return categories[3];
}

function parseQuest(raw) {
  const data = raw?.data ?? raw;
  if (!data?.storyList || typeof data.storyList !== 'object') {
    throw new Error('Project Amberの任務JSON（storyList）が見つかりません。');
  }
  const missions = [], scenes = [], speakers = new Set();
  for (const chapter of values(data.storyList)) {
    const mission = { title: chapter?.info?.title || `任務 ${missions.length + 1}`, scenes: [] };
    for (const step of values(chapter?.story)) {
      const tasks = values(step?.taskData).filter(task => task?.items && typeof task.items === 'object' && Object.keys(task.items).length);
      for (const [index, task] of tasks.entries()) {
        const baseTitle = step.stepDescription || step.title || `会話 ${step.id ?? mission.scenes.length + 1}`;
        const title = tasks.length > 1 ? `${baseTitle}（${index + 1}/${tasks.length}）` : baseTitle;
        const nodes = new Map();
        for (const [id, item] of Object.entries(task.items)) {
          if (!['SingleDialog','MultiDialog'].includes(item?.type) || !Array.isArray(item.text)) {
            throw new Error('未対応の会話形式です（ID ' + id + '）。');
          }
          const role = key(item?.role);
          if (role) speakers.add(role);
          const lines = values(item?.text).map(line => ({ raw: key(line?.text), text: plain(line?.text), next: key(line?.next) }));
          nodes.set(id, { role, lines, choice: item?.type === 'MultiDialog' || lines.length > 1 });
        }
        const uid = JSON.stringify([key(data.info?.id),key(chapter.id),key(step.id),key(task.initDialog)]);
        const scene = { uid, index: scenes.length, mission: missions.length, title, start: key(task.initDialog), nodes };
        scenes.push(scene);
        mission.scenes.push(scene);
      }
    }
    if (mission.scenes.length) missions.push(mission);
  }
  if (!scenes.length) throw new Error('表示できる会話がありません。');
  const id = key(data.info?.id);
  if (!id || !scenes.every(scene => scene.nodes.has(scene.start))) {
    throw new Error('任務IDまたは会話の開始位置を確認できません。');
  }
  if (new Set(scenes.map(scene => scene.uid)).size !== scenes.length) {
    throw new Error('同じ識別子の場面が複数あるため、追加できません。');
  }
  const category = classify(data.info);
  const prefix = data.info?.chapterNum || events.get(id);
  const title = [...new Set([prefix,data.info?.chapterTitle].filter(Boolean))].join('　') || '任務会話';
  return { id, category, title: title + (id ? ' 〔' + id + '〕' : ''), missions, scenes, speakers: [...speakers].sort((a,b) => a.localeCompare(b,'ja')) };
}

// 検索先まで到達する経路を探し、途中で通る選択肢だけを選ぶ。
function choicesTo(scene, target) {
  const result = new Map();
  const parent = new Map([[scene.start, null]]);
  const queue = [scene.start];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (id === target) {
      let cursor = id;
      while (parent.get(cursor)) {
        const { from, index } = parent.get(cursor);
        if (scene.nodes.get(from).choice) result.set(from, index);
        cursor = from;
      }
      return result;
    }
    const node = scene.nodes.get(id);
    node?.lines.forEach(({next}, index) => {
      if (scene.nodes.has(next) && !parent.has(next)) {
        parent.set(next, { from: id, index });
        queue.push(next);
      }
    });
  }
  return null;
}

let book, current, selections = new Map(), focused = '', results = [], shown = 0;
const setOptions = (select, entries) => select.replaceChildren(...entries.map(([value,label]) => new Option(label,value)));
const special = role => role === 'フリンズ' ? ' flins' : role === 'イルーガ' ? ' illuga' : '';

function showScene(scene, target = '', resume = false) {
  const fromList = $('read').hidden;
  if (fromList) switchPage('read');
  current = scene;
  selections = target ? choicesTo(scene, target) : new Map(state.paths?.[scene.uid] || []);
  const reachable = selections !== null;
  selections ??= new Map();
  focused = target;
  const category = book.acts[scene.act].category;
  if ($('category').value !== category || !$('act').options.length) {
    $('category').value = category;
    setOptions($('act'),book.acts.flatMap((act,i)=>act.category === category ? [[i,act.title]] : []));
  }
  $('act').value = String(scene.act);
  setOptions($('mission'),book.acts[scene.act].missions.map(m=>[m.index,m.title]));
  $('mission').value = String(scene.mission);
  setOptions($('scene'), book.missions[scene.mission].scenes.map(s => [s.index,s.title]));
  $('scene').value = String(scene.index);
  $('previous').disabled = scene.index === 0;
  $('next').disabled = scene.index === book.scenes.length - 1;
  $('scene-heading').textContent = scene.title;
  $('scene-note').textContent = `${book.acts[scene.act].category} ／ ${book.acts[scene.act].title} ／ ${book.missions[scene.mission].title} ／ 開始ID ${scene.start || '記録なし'}`;
  if (resume) selections = new Map(state.branch);
  $('continue').disabled = $('next').disabled;
  $('notes').hidden = true;
  $('memo').value = state.notes[scene.uid] ?? '';
  $('note-status').textContent = '';
  updateActions();
  render(reachable ? '' : target);
  recordVisit();
  if (fromList && !target) $('scene-heading').scrollIntoView();
  if (target) {
    const row = $('dialogue').querySelector('.active');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'center'});
  }
}

function makeLine(id, node, isolated = false) {
  const row = el('li', undefined, 'line' + special(node.role) + (id === focused ? ' active' : ''));
  row.dataset.dialog = id;
  row.tabIndex = -1;
  const heading = el('div', undefined, 'line-head');
  heading.append(el('strong', node.role || '話者表記なし'), el('small', id));
  row.append(heading);
  if (node.choice && !isolated) {
    const choices = el('div', undefined, 'choices');
    node.lines.forEach(({text}, index) => {
      const button = el('button', displayText(text) || `選択肢 ${index + 1}`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(selections.get(id) === index));
      button.addEventListener('click', () => {
        // 別の選択肢に切り替えた場合、以後の選択を解除する。
        const downstream = new Set();
        const pending = node.lines.map(line => line.next);
        while (pending.length) {
          const branch = pending.pop();
          if (branch === id || downstream.has(branch)) continue;
          downstream.add(branch);
          current.nodes.get(branch)?.lines.forEach(line => pending.push(line.next));
        }
        for (const branch of downstream) selections.delete(branch);
        selections.set(id, index);
        recordVisit();
        focused = '';
        render();
        [...$('dialogue').children].find(item => item.dataset.dialog === id)?.querySelectorAll('button')[index]?.focus({preventScroll:true});
      });
      choices.append(button);
    });
    row.append(choices);
  } else {
    for (const line of node.lines) row.append(el('p',displayText(line.text)));
  }
  return row;
}

function render(isolated = '') {
  const fragment = document.createDocumentFragment();
  const seen = new Set();
  let id = current.start;
  let message = 'この会話はここで終了します。';
  if (!id) message = '会話の開始IDが記録されていません。';
  while (!terminal(id)) {
    const node = current.nodes.get(id);
    if (!node || seen.has(id)) {
      message = seen.has(id) ? `会話ID ${id} に戻るため、ここで表示を止めました。` : `会話ID ${id} の続きはこの場面にありません。`;
      break;
    }
    seen.add(id);
    fragment.append(makeLine(id, node));
    if (node.choice && !selections.has(id)) {
      message = '選択肢を選ぶと会話の続きが表示されます。';
      break;
    }
    id = node.lines[selections.get(id) ?? 0]?.next ?? '';
  }
  if (isolated && !seen.has(isolated) && current.nodes.has(isolated)) {
    fragment.append(makeLine(isolated,current.nodes.get(isolated),true));
    message = '検索結果の台詞には開始IDから到達できません。会話順とは別に表示しています。';
  }
  $('dialogue').replaceChildren(fragment);
  $('ending').textContent = message;
}

let cast = '';
function search() {
  clearTimeout(typing);
  for (const button of document.querySelectorAll('[data-cast]')) {
    button.setAttribute('aria-pressed',String(cast === button.dataset.cast));
  }
  const filter = $('speaker').value;
  const words = normalized($('keyword').value).trim().split(/\s+/).filter(Boolean);
  $('search-tip').hidden = !!(filter || words.length || cast);
  $('search-panel').hidden = !filter && !words.length && !cast;
  if ($('search-panel').hidden) {
    focused = '';
    results = [];
    $('results').replaceChildren();
    render();
    return;
  }
  results = [];
  const required = cast === '両方' ? ['フリンズ','イルーガ'] : [cast];
  for (const scene of book.scenes) {
    if (cast && !required.every(role => scene.roles.has(role))) continue;
    const context = scene.searchContext ??= normalized([book.acts[scene.act].category,
      book.acts[scene.act].title,scene.title,book.missions[scene.mission].title].join(' '));
    const remaining = words.filter(word=>!context.includes(word));
    for (const [id,node] of scene.nodes) {
      if (cast && !filter && !words.length && !required.includes(node.role)) continue;
      if (filter && node.role !== filter) continue;
      if (node.gender !== state.gender) {
        node.gender = state.gender;
        node.preview = node.lines.map(line => displayText(line.text)).join(' ／ ');
        node.lookup = normalized([node.role,node.preview,id].join(' '));
      }
      if (remaining.every(word => node.lookup.includes(word))) {
        const text = node.preview;
        results.push({scene,id,node,text});
        if (cast && !filter && !words.length) break;
      }
    }
  }
  $('result-count').textContent = `${results.length}${cast && !filter && !words.length ? '場面' : '件'} · 全資料`;
  $('results').replaceChildren();
  shown = 0;
  appendResults();
}

function appendResults() {
  for (const {scene,id,node,text} of results.slice(shown,shown+25)) {
    const button = el('button', undefined, 'result');
    button.type = 'button';
    const summary = text.length > 110 ? text.slice(0,110) + '…' : text;
    button.append(el('strong',node.role || '話者表記なし'),document.createTextNode('　'+summary),
      el('small',`${book.acts[scene.act].category} ／ ${book.acts[scene.act].title} ／ ${book.missions[scene.mission].title} ／ ${scene.title} ／ ${id}`));
    button.addEventListener('click',()=>showScene(scene,id));
    const item = el('li');
    item.append(button);
    $('results').append(item);
  }
  shown += 25;
  $('more').hidden = shown >= results.length;
}

const library = new Map();
function compileLibrary() {
  const order = ['1307','1004','1602','1600','1601','1603','1604','1605','1606','1607','1608','1609','1611'];
  const eventOrder = ["10261", "10262", "10263", "10264", "10229", "10236", "10237", "70131", "70132", "70133", "70134", "70135", "70136", "70137", "70138", "76509", "76510", "76500", "76507", "76511", "76512", "76680", "10249", "10250", "10251", "10268", "10269", "10270", "10271", "10272", "10273", "10290", "10291", "10292"];
  const rank = act => {
    if (act.category === '魔神任務') return order.includes(act.id) ? order.indexOf(act.id) : order.length;
    if (events.has(act.id)) return eventOrder.indexOf(act.id);
    return 0;
  };
  const acts = [...library.values()].sort((a,b) => categories.indexOf(a.category)-categories.indexOf(b.category) || rank(a)-rank(b) || a.id.localeCompare(b.id,'ja',{numeric:true}));
  const missions = [], scenes = [], speakers = new Set();
  for (const [actIndex,act] of acts.entries()) {
    act.speakers.forEach(role => speakers.add(role));
    for (const mission of act.missions) {
      mission.index = missions.length;
      missions.push(mission);
      for (const scene of mission.scenes) {
        scene.act = actIndex;
        scene.mission = mission.index;
        scene.index = scenes.length;
        scene.roles = new Set([...scene.nodes.values()].map(node => node.role));
        scenes.push(scene);
      }
    }
  }
  return {acts, missions, scenes, byId: new Map(scenes.map(s => [s.uid,s])), speakers:[...speakers].sort((a,b)=>a.localeCompare(b,'ja'))};
}

$('category').addEventListener('change',()=>{
  const first = book.acts.find(act=>act.category === $('category').value);
  $('act').replaceChildren();
  showScene(first.scenes[0]);
});
$('act').addEventListener('change',()=>showScene(book.acts[Number($('act').value)].scenes[0]));
$('gender').addEventListener('change',()=>{
  state.gender = $('gender').value;
  saveState();
  render();
  if (!$('search-panel').hidden) search();
});
$('appear').addEventListener('click',event=>{
  const value = event.target.dataset.cast;
  if (!value) return;
  cast = value === cast ? '' : value;
  search();
});
$('mission').addEventListener('change',()=>showScene(book.missions[Number($('mission').value)].scenes[0]));
$('scene').addEventListener('change',()=>showScene(book.scenes[Number($('scene').value)]));
for (const [button,direction] of [['previous',-1],['next',1]]) {
  $(button).addEventListener('click',()=>showScene(book.scenes[current.index+direction]));
}
$('speaker').addEventListener('change',search);
let typing;
$('keyword').addEventListener('input',()=>{
  clearTimeout(typing);
  typing = setTimeout(search,120);
});
$('more').addEventListener('click',appendResults);
$('clear').addEventListener('click',()=>{
  cast = '';
  $('keyword').value = $('speaker').value = '';
  search();
  $('keyword').focus();
});

// 公開先のパスごとに保存領域を分ける。原文JSONは読み込み時だけ書き込む。
const base = new URL('./', location.href);
const sources = new Map();
const format = 'nod-krai-library/1';
let db;
let revision = 0;
let state = {theme:'', gender:'M', stars:[], recent:[], notes:{}, last:'', branch:[]};
let listType = 'stars';
let writes = Promise.resolve();
let busy = false;

function openDatabase() {
  return new Promise((resolve,reject)=>{
    const request = indexedDB.open('nod-krai:' + base.pathname, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('sources');
      request.result.createObjectStore('settings');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function readDatabase() {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(['sources','settings']);
    const documents = tx.objectStore('sources').getAll();
    const settings = tx.objectStore('settings').get('state');
    tx.oncomplete = () => resolve({documents:documents.result, saved:settings.result});
    tx.onabort = () => reject(tx.error);
  });
}

// 復元では資料と設定を同じトランザクションに入れ、失敗時には両方を戻す。
function commit(snapshot, additions, replace) {
  return new Promise((resolve,reject)=>{
    const tx = db.transaction(additions ? ['sources','settings'] : ['settings'],'readwrite');
    const settings = tx.objectStore('settings');
    const previous = settings.get('state');
    let stale = false;
    previous.onsuccess = () => {
      if ((previous.result?.revision ?? 0) !== revision) {
        stale = true;
        tx.abort();
        return;
      }
      if (additions) {
        const store = tx.objectStore('sources');
        if (replace) store.clear();
        for (const [id,text] of additions) store.add(text,id);
      }
      settings.put({revision:revision+1, value:snapshot}, 'state');
    };
    tx.oncomplete = () => { revision++; resolve(); };
    tx.onabort = () => reject(new Error(stale
      ? '別の画面で資料が更新されました。この画面での変更は保存できません。必要なメモを控えてから開き直してください。'
      : '保存できませんでした。端末の空き容量とサイトデータの設定をご確認ください。'));
  });
}

function report(message) {
  $('error').textContent = message;
  $('error').hidden = false;
}

function saveState(additions = null, replace = false, value = state) {
  const snapshot = JSON.stringify(value);
  const done = writes.then(()=>commit(snapshot, additions, replace));
  writes = done.catch(error=>report(error.message));
  return done;
}

function recordVisit() {
  state.last = current.uid;
  state.recent = [current.uid,...state.recent.filter(id=>id!==current.uid)].slice(0,100);
  state.branch = [...selections];
  state.paths ??= {};
  if (state.branch.length) state.paths[current.uid] = state.branch;
  else delete state.paths[current.uid];
  saveState();
}

function updateActions() {
  const starred = state.stars.includes(current.uid);
  $('bookmark').textContent = starred ? '★ お気に入り済み' : '☆ お気に入り';
  $('bookmark').setAttribute('aria-pressed', String(starred));
  $('edit').textContent = !$('notes').hidden ? 'メモを閉じる' : state.notes[current.uid] ? 'メモを読む' : 'メモを書く';
  $('edit').setAttribute('aria-expanded',String(!$('notes').hidden));
}
$('bookmark').onclick = () => {
  const id = current.uid;
  state.stars = state.stars.includes(id) ? state.stars.filter(x=>x!==id) : [id,...state.stars];
  updateActions();
  saveState();
};
$('edit').onclick = () => {
  $('notes').hidden = !$('notes').hidden;
  updateActions();
  if (!$('notes').hidden) $('memo').focus();
};
let noteVersion = 0;
$('memo').oninput = () => {
  const id = current.uid;
  const text = $('memo').value;
  if (text) state.notes[id] = text;
  else delete state.notes[id];
  const version = ++noteVersion;
  $('note-status').textContent = '保存中…';
  saveState().then(()=>{
    if (current.uid === id && noteVersion === version) $('note-status').textContent = '端末に保存済み';
  },()=>{
    $('note-status').textContent = '保存できません。メモを別の場所に控えてください。';
  });
};

function showList() {
  for (const button of document.querySelectorAll('[data-list]')) {
    button.setAttribute('aria-pressed', String(button.dataset.list === listType));
  }
  const keys = listType === 'notes' ? Object.keys(state.notes).reverse() : state[listType];
  $('stars-text').hidden = listType !== 'stars' || !state.stars.length;
  $('saved-count').textContent = keys.length + '場面' + (listType==='recent' ? '（最近開いた順・最大100件）' : '');
  $('saved-list').replaceChildren();
  for (const uid of keys) {
    const scene = book.byId.get(uid);
    if (!scene) continue;
    const button = el('button',undefined,'result');
    button.append(el('strong',scene.title),
      el('small',book.acts[scene.act].title + ' ／ ' + book.missions[scene.mission].title + ' ／ ' + scene.start));
    if (state.notes[uid]) button.append(el('p',state.notes[uid].slice(0,140)));
    button.onclick = () => {
      showScene(scene);
      if (listType === 'notes') {
        $('notes').hidden = false;
        updateActions();
      }
    };
    const item = el('li');
    item.append(button);
    $('saved-list').append(item);
  }
}
$('lists').onclick = event => {
  if (!event.target.dataset.list) return;
  listType = event.target.dataset.list;
  showList();
};

function switchPage(page) {
  for (const button of document.querySelectorAll('[data-page]')) {
    const selected = button.dataset.page === page;
    $(button.dataset.page).hidden = !selected;
    if (selected) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  $('status').textContent = '';
  if (page === 'saved') showList();
  if (page === 'settings') {
    $('settings').append($('offline'));
    $('stats').textContent = library.size + '資料 ／ お気に入り ' + state.stars.length + '件 ／ メモ ' + Object.keys(state.notes).length + '件';
  }
  if (page === 'read' && !library.size) document.querySelector('main').append($('offline'));
  window.scrollTo(0,0);
}

for (const button of document.querySelectorAll('[data-page]')) {
  button.onclick = () => switchPage(button.dataset.page);
}
$('open-restore').onclick = () => switchPage('settings');
$('to-start').onclick = () => $('scene-heading').scrollIntoView();
$('continue').onclick = () => {
  $('next').click();
  $('scene-heading').scrollIntoView();
};

function theme() {
  if (state.theme) document.documentElement.dataset.theme = state.theme;
  else delete document.documentElement.dataset.theme;
}
$('theme').onchange = () => {
  state.theme = $('theme').value;
  theme();
  saveState();
};

function refresh() {
  $('theme').value = state.theme;
  $('gender').value = state.gender;
  theme();
  book = compileLibrary();
  const empty = library.size === 0;
  for (const id of ['find','saved']) document.querySelector('[data-page="'+id+'"]').disabled = empty;
  $('welcome').hidden = !empty;
  $('workspace').hidden = empty;
  $('export').disabled = empty;
  switchPage('read');
  if (empty) return;
  $('settings').append($('offline'));
  $('chapter').textContent = book.acts.length+'資料 ／ '+book.missions.length+'任務 ／ '+book.scenes.length+'場面';
  setOptions($('category'), categories.flatMap(category=>{
    const count = book.acts.filter(act=>act.category===category).length;
    return count ? [[category,category+'（'+count+'）']] : [];
  }));
  $('act').replaceChildren();
  setOptions($('speaker'),[['','すべての登場人物'], ...book.speakers.map(role=>[role,role])]);
  $('keyword').value = '';
  cast = '';
  const last = book.byId.get(state.last);
  showScene(last || book.scenes[0], '', Boolean(last));
  search();
}

async function withFiles(event, action) {
  const files = Array.from(event.target.files);
  event.target.value = '';
  if (!files.length || busy) return;
  busy = true;
  $('error').hidden = true;
  $('status').textContent = 'ファイルを確認しています…';
  document.querySelector('main').inert = true;
  document.querySelector('nav').inert = true;
  try {
    await action(files);
  } catch (error) {
    report(error.message);
    $('status').textContent = '';
  } finally {
    busy = false;
    document.querySelector('main').inert = false;
    document.querySelector('nav').inert = false;
    window.scrollTo(0,0);
  }
}

async function addFiles(files) {
  const additions = new Map(), parsed = new Map(), errors = [];
  let duplicate = 0;
  for (const file of files) {
    try {
      const text = (await file.text()).replace(/^\uFEFF/,'');
      const act = parseQuest(JSON.parse(text));
      if (library.has(act.id) || parsed.has(act.id)) {
        duplicate++;
        continue;
      }
      additions.set(act.id,text);
      parsed.set(act.id,act);
    } catch (error) {
      errors.push(file.name+' — '+(error instanceof SyntaxError ? 'JSONを解析できません。' : error.message));
    }
  }
  if (additions.size) {
    await saveState(additions);
    for (const [id,act] of parsed) {
      sources.set(id,additions.get(id));
      library.set(id,act);
    }
    refresh();
  }
  const summary = additions.size+'件追加 ／ 同じ任務ID '+duplicate+'件をスキップ';
  if (errors.length) report(errors.join(' ／ '));
  $('status').textContent = summary;

}
for (const id of ['file','add']) $(id).onchange = event => withFiles(event,addFiles);

$('export').onclick = () => {
  const backup = JSON.stringify({format, documents:[...sources.values()], state});
  const url = URL.createObjectURL(new Blob([backup],{type:'application/json'}));
  const link = el('a');
  link.href = url;
  link.download = 'ナド・クライ会話資料館_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),120000);
};

function validateBackup(backup) {
  function verify(ok) {
    if (!ok) throw new Error('対応するバックアップではないか、データが破損しています。');
  }
  verify(backup?.format === format && Array.isArray(backup.documents) && backup.documents.length);
  const parsed = new Map(), raw = new Map(), scenes = new Map();
  for (const text of backup.documents) {
    verify(typeof text === 'string');
    const act = parseQuest(JSON.parse(text));
    verify(!parsed.has(act.id));
    parsed.set(act.id,act);
    raw.set(act.id,text);
    for (const scene of act.scenes) scenes.set(scene.uid,scene);
  }
  const prefs = backup.state;
  verify(prefs && ['light','dark',''].includes(prefs.theme) && ['M','F',''].includes(prefs.gender));
  for (const list of [prefs.stars,prefs.recent]) {
    verify(Array.isArray(list) && list.every(uid=>scenes.has(uid)) && list.length===new Set(list).size);
  }
  verify(prefs.notes && typeof prefs.notes === 'object' && !Array.isArray(prefs.notes));
  for (const [uid,note] of Object.entries(prefs.notes)) verify(scenes.has(uid) && typeof note==='string');
  verify(scenes.has(prefs.last) && Array.isArray(prefs.branch));
  function verifyPath(uid,path) {
    verify(scenes.has(uid) && Array.isArray(path));
    for (const pair of path) {
      verify(Array.isArray(pair) && pair.length===2);
      const [id,index] = pair;
      const node = scenes.get(uid).nodes.get(id);
      verify(node?.choice && Number.isInteger(index) && index>=0 && index<node.lines.length);
    }
  }
  verifyPath(prefs.last,prefs.branch);
  if (prefs.paths !== undefined) {
    verify(prefs.paths && typeof prefs.paths==='object' && !Array.isArray(prefs.paths));
    for (const [uid,path] of Object.entries(prefs.paths)) verifyPath(uid,path);
  }
  return {parsed,raw,prefs};
}

$('restore').onchange = event => withFiles(event,async ([file])=>{
  const {parsed,raw,prefs} = validateBackup(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
  if (!confirm('現在の資料と設定をバックアップの内容（'+parsed.size+'資料、メモ'+Object.keys(prefs.notes).length+'件）に置き換えますか？')) {
    $('status').textContent = '復元を取り消しました。';
    return;
  }
  await saveState(raw,true,prefs);
  sources.clear();
  library.clear();
  for (const [id,act] of parsed) {
    sources.set(id,raw.get(id));
    library.set(id,act);
  }
  state = prefs;
  refresh();
  $('status').textContent = 'バックアップを復元しました。';
});

async function boot() {
  const nav = document.querySelector('nav');
  nav.inert = true;
  try {
    db = await openDatabase();
    const {documents,saved} = await readDatabase();
    if (saved) {
      revision = saved.revision;
      state = JSON.parse(saved.value);
    }
    for (const text of documents) {
      const act = parseQuest(JSON.parse(text));
      sources.set(act.id,text);
      library.set(act.id,act);
    }
    refresh();
    nav.inert = false;
  } catch (error) {
    report('資料を開けません。通常のブラウザでサイトデータの保存を許可し、開き直してください。 '+error.message);
  } finally {
    $('loading').hidden = true;
  }
}
boot();

async function offlineReady() {
  try {
    if (!('serviceWorker' in navigator)) throw new Error();
    const registration = await navigator.serviceWorker.register('./sw.js');
    const worker = registration.installing;
    if (worker && !registration.active) {
      worker.addEventListener('statechange',()=>{
        if (worker.state === 'redundant' && !registration.active) {
          $('offline').textContent = 'オフラインの準備に失敗しました。公開用ファイルと接続を確認し、再読み込みしてください。';
        }
      });
    }
    await navigator.serviceWorker.ready;
    $('offline').textContent = '✓ オフラインで利用できます';
  } catch {
    $('offline').textContent = 'オフラインの準備ができません。HTTPSで開き、通信環境を確認してください。';
  }
}
offlineReady();

// テキスト出力。記録された台詞と、経路を示す案内文は別に扱う。
function chosenLines(scene) {
  const picks = scene===current ? selections : new Map(state.paths?.[scene.uid] || []);
  const rows = [], seen = new Set();
  let id = scene.start, reason = '';
  while (!terminal(id)) {
    const node = scene.nodes.get(id);
    if (!node) { reason='missing'; break; }
    if (seen.has(id)) { reason='loop'; break; }
    seen.add(id);
    if (node.choice && !picks.has(id)) { reason='pending'; break; }
    const index = node.choice ? picks.get(id) : 0;
    const line = node.lines[index];
    if (!line) { reason='missing'; break; }
    rows.push({id,role:node.role,line});
    id = line.next;
  }
  return {scene,rows,reason};
}

// 直線部分をまとめ、分岐や合流を番号で参照する。循環や共有の続きも一度だけ収録。
function allLines(scene) {
  const starts = new Set([scene.start]), incoming = new Map();
  for (const node of scene.nodes.values()) {
    for (const {next} of node.lines) {
      if (terminal(next) || !scene.nodes.has(next)) continue;
      const n = (incoming.get(next) || 0) + 1;
      incoming.set(next,n);
      if (node.choice || n > 1) starts.add(next);
    }
  }
  for (const id of scene.nodes.keys()) if (!incoming.has(id)) starts.add(id);

  const owners = new Map(), blocks = [];
  function build(start) {
    if (owners.has(start)) return;
    const block = {rows:[],links:[],parents:0,children:new Set()};
    blocks.push(block);
    let id = start;
    while (true) {
      const node = scene.nodes.get(id);
      owners.set(id,block);
      for (const [i,line] of node.lines.entries()) {
        block.rows.push({id,role:node.role,line,block,option:node.choice ? i+1 : 0});
      }
      const next = node.lines[0]?.next;
      if (node.choice || !next || terminal(next) || starts.has(next) || owners.has(next) || !scene.nodes.has(next)) {
        block.links = node.lines.map(line=>line.next);
        break;
      }
      id = next;
    }
  }
  for (const id of starts) build(id);
  for (const id of scene.nodes.keys()) build(id);
  for (const block of blocks) {
    for (const id of block.links) {
      const dest = owners.get(id);
      if (terminal(id) || !dest || block.children.has(dest)) continue;
      block.children.add(dest);
      dest.parents++;
    }
  }
  // 合流は原則として各経路の後に置き、周回では訪問済みの区間に戻す。
  const order = [], queue = [owners.get(scene.start)];
  let cursor = 0, detached = false;
  while (order.length < blocks.length) {
    if (cursor === queue.length) {
      const next = blocks.find(b=>!b.num && b.reachable)
        || blocks.find(b=>!b.num && !b.parents) || blocks.find(b=>!b.num);
      if (!next.reachable) detached = true;
      queue.push(next);
    }
    const block = queue[cursor++];
    if (block.num) continue;
    block.num = order.length + 1;
    block.detached = detached;
    order.push(block);
    for (const dest of block.children) {
      if (!detached) dest.reachable = true;
      if (!--dest.parents && !dest.num) queue.push(dest);
    }
  }
  const rows = order.flatMap(block=>block.rows);
  for (const row of rows) row.dest = owners.get(row.line.next);
  const missing = rows.some(r=>!terminal(r.line.next) && !r.dest);
  return {scene,rows,graph:blocks.length>1 || rows.some(r=>r.option) || missing ||
    rows.some(r=>r.dest===r.block && r.block.rows.at(-1)===r),detached,reason:missing?'missing':''};
}

const output = (() => {
  const ui = name => $('out-'+name);
  const dialog = $('out');
  let groups = [], outputText = '', serial = 0;
  const roleName = role => role || '話者表記なし';
  function phrase(row) {
    const mode = ui('gender').value;
    return mode==='raw' ? row.line.raw : displayText(row.line.text,mode);
  }
  function checkbox(parent,value,text,checked=false,caption='') {
    const label = el('label'), input = el('input');
    input.type = 'checkbox';
    input.value = value;
    input.checked = checked;
    const name = el('span',text);
    if (caption) name.append(el('small',caption));
    label.append(input,name);
    parent.append(label);
  }
  function checked(id) {
    return [...ui(id).querySelectorAll('input:checked')].map(input=>input.value);
  }
  function updateRoles() {
    const old = new Set(checked('roles'));
    const roles = new Set(groups.flatMap(group=>group.rows.map(row=>row.role)));
    const priority = ['フリンズ','イルーガ','旅人'];
    const sorted = [...priority.filter(r=>roles.has(r)), ...[...roles].filter(r=>!priority.includes(r)).sort((a,b)=>a.localeCompare(b,'ja'))];
    ui('roles').replaceChildren();
    for (const role of sorted) checkbox(ui('roles'),role,roleName(role),old.has(role));
  }
  function rangeOptions(keep) {
    const rows = groups[0].rows;
    const first = ui('first'), last = ui('last');
    const a = keep ? first.value : '0', b = keep ? last.value : String(rows.length-1);
    const options = rows.map((r,i)=>[i,(i+1)+' · '+r.id+' '+roleName(r.role)+'　'+phrase(r).slice(0,45)]);
    for (const select of [first,last]) {
      setOptions(select,options);
      select.disabled = !rows.length;
    }
    first.value = a;
    last.value = b;
  }
  function collect() {
    const scope = ui('scope').value;
    const stars = scope==='stars', range=scope==='range';
    ui('stars').hidden = !stars;
    ui('range').hidden = !range;
    const mission = book.missions[current.mission];
    const scenes = stars ? checked('favs').map(id=>book.byId.get(id))
      : scope==='mission' ? mission.scenes : [current];
    ui('info').textContent = stars ? 'お気に入り一覧の順に出力します。'
      : scope==='mission' ? mission.title+' ／ '+scenes.length+'場面'
      : current.title;
    groups = scenes.map(ui('path').value==='all' ? allLines : chosenLines);
    if (range) rangeOptions(false);
    updateRoles();
    preview();
  }
  function formatGroup(group,rows) {
    const parts = [], scene = group.scene;
    if (ui('mission').checked) parts.push('【任務】'+book.missions[scene.mission].title);
    if (ui('scene').checked) parts.push('【場面】'+scene.title);
    if (ui('ids').checked) parts.push('【開始ID】'+scene.start);
    const kept = new Set(rows.map(r=>r.block));
    let lastBlock;
    for (const row of rows) {
      const block = row.block;
      if (group.graph && block!==lastBlock) {
        parts.push('〔区間 '+block.num+(block.detached?'・開始点から未接続':'')+'〕');
        lastBlock = block;
      }
      const metadata = [];
      if (ui('ids').checked) metadata.push('['+row.id+']');
      if (ui('names').checked && row.role) metadata.push(row.role);
      if (row.option) metadata.push('〈選択肢 '+row.option+'〉');
      parts.push((metadata.length ? metadata.join(' ')+'　':'')+phrase(row));
      if (group.graph && (row.option || block.rows.at(-1)===row)) {
        const next = row.line.next;
        const link = terminal(next) ? '終了' : !row.dest
          ? '接続先の記録なし'+(ui('ids').checked?' '+next:'')
          : '区間 '+row.dest.num+(kept.has(row.dest)?'':'（出力対象外）');
        parts.push('　→ '+link);
      }
    }
    return parts.join('\n');
  }
  function preview() {
    serial++;
    const filter = ui('who').value==='pick';
    ui('roles').hidden = !filter;
    const roles = new Set(checked('roles'));
    const range = ui('scope').value==='range';
    const first = Number(ui('first').value), last = Number(ui('last').value);
    const pieces = [], hints = [];
    let count = 0;
    if (ui('path').value==='all') {
      hints.push('区間番号と矢印で分岐を示し、合流後の台詞は一度だけ収録します。');
      if (range) hints.push('開始と終了は、出力順の番号で指定します。');
    } else {
      const pending = groups.filter(g=>g.reason==='pending').length;
      if (pending) hints.push('未選択の分岐があるため、'+pending+'場面は選択肢の直前までです。続きを含めるには「すべての分岐」を選べます。');
      if (groups.some(g=>g.reason==='loop')) hints.push('循環は一周で止めています。');
    }
    if (groups.some(g=>g.detached)) hints.push('開始点からたどれない記録は未接続と明記します。');
    if (groups.some(g=>g.reason==='missing')) hints.push('続きが記録されていない箇所があります。');
    if (ui('gender').value==='raw') hints.push('JSONの台詞を改行記号・装飾タグ・男女の記号ごと残します。');
    if (filter) hints.push('チェックした人物の発言だけを抜粋します。');
    ui('notice').textContent = hints.join('\n');
    ui('notice').hidden = !hints.length;
    for (const group of groups) {
      const slice = range ? group.rows.slice(first,last+1) : group.rows;
      const rows = filter ? slice.filter(r=>roles.has(r.role)) : slice;
      if (!rows.length) continue;
      count+=rows.length;
      pieces.push(formatGroup(group,rows));
    }
    outputText = pieces.join('\n\n');
    ui('preview').value = outputText;
    ui('preview').scrollTop = 0;
    ui('copy').disabled = ui('save').disabled = !outputText;
    ui('summary').textContent = !groups.length ? 'お気に入りから場面を選んでください'
      : range && first>last ? '終了位置を開始位置以降にしてください'
      : filter && !roles.size ? '人物を選んでください'
      : !outputText ? '対象の発言がありません'
      : pieces.length+'場面 ／ '+count+'発言 ／ '+[...outputText].length.toLocaleString('ja')+'文字';
  }
  function open(scope) {
    ui('scope').value = scope;
    ui('scope').querySelector('[value=stars]').disabled = !state.stars.length;
    ui('path').value = scope==='stars' || (!selections.size && chosenLines(current).reason==='pending') ? 'all':'chosen';
    ui('gender').value = state.gender;
    ui('who').value = 'all';
    ui('roles').replaceChildren();
    ui('favs').replaceChildren();
    for (const uid of state.stars) {
      const scene = book.byId.get(uid);
      checkbox(ui('favs'),uid,scene.title,true,book.missions[scene.mission].title+' ／ '+scene.start);
    }
    collect();
    dialog.showModal();
    ui('body').scrollTop=0;
  }
  ui('body').addEventListener('change',event=>{
    const target = event.target;
    if (target===ui('scope') || target===ui('path') || ui('favs').contains(target)) {
      if (target===ui('scope') && ['stars','mission'].includes(target.value)) ui('path').value='all';
      collect();
    } else {
      if (target===ui('gender') && ui('scope').value==='range') rangeOptions(true);
      preview();
    }
  });
  for (const action of ['check','uncheck']) ui(action).onclick = ()=>{
    for (const input of ui('favs').querySelectorAll('input')) input.checked=action==='check';
    collect();
  };
  ui('close').onclick = ()=>dialog.close();
  dialog.addEventListener('close',()=>{
    serial++;
    groups=[];
    outputText=ui('preview').value='';
    for (const id of ['first','last','favs','roles']) ui(id).replaceChildren();
  });
  ui('copy').onclick = async ()=>{
    const token = serial;
    try {
      await navigator.clipboard.writeText(outputText);
      if (serial===token) ui('summary').textContent = 'コピーしました';
    } catch {
      if (serial!==token) return;
      const area = ui('preview');
      area.focus();
      area.select();
      area.setSelectionRange(0,area.value.length);
      let copied = false;
      try { copied=document.execCommand('copy'); } catch {}
      ui('summary').textContent = copied ? 'コピーしました' : 'プレビューを長押しして「すべてを選択」→「コピー」';
    }
  };
  ui('save').onclick = ()=>{
    const scope = ui('scope').value;
    const title = scope==='stars' ? 'お気に入り' : scope==='mission' ? book.missions[current.mission].title : current.title;
    const safe = [...title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_')].slice(0,42).join('');
    const url = URL.createObjectURL(new Blob([outputText],{type:'text/plain;charset=utf-8'}));
    const link = el('a');
    link.download = '会話_'+safe+(scope==='stars'?'':'_'+current.start)+'.txt';
    link.href=url;
    dialog.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),120000);
    ui('summary').textContent = 'TXTが開いたら共有から「ファイルに保存」を選べます';
  };
  return {open};
})();
$('open-text').onclick = ()=>output.open('scene');
$('stars-text').onclick = ()=>output.open('stars');
