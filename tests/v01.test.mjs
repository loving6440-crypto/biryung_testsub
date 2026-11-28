// V.01: 산출물 다시 만들기 · schema.sql 한 벌 · 관리자 코드 잠금 · 접속 주소 · 서버 전체 지우기 · 만물 도감 · 대화 로그 부하
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('V.01: schema.sql 은 본문이 한 벌이고 V.01 패치가 맨 끝에 붙는다(다시 실행하면 V.01 상태로 끝난다)', () => {
  const sql = read('supabase/schema.sql'), patch = read('supabase/v01_patch.sql');
  const head = '-- 秘靈 · 비령 — Supabase 표.';
  assert.equal(sql.split(head).length - 1, 1, '본문이 두 번 들어 있지 않다');
  assert.ok(sql.trimEnd().endsWith(patch.trimEnd()), 'V.01 패치가 맨 끝');
  // D.06.15 의 「복구」(저장본 q.flags 를 표로 넣기)는 schema 에도 패치에도 없다
  for (const s of [sql, patch]) {
    assert.ok(!s.includes("{story,q,flags}"), '저장본에서 표를 되살리지 않는다');
    assert.ok(!s.includes('cloud_saves cs join'), '옛 백업에서 표를 되살리지 않는다');
  }
  // 마지막 정의가 V.01 의 것
  const last = (name) => sql.slice(sql.lastIndexOf(`create or replace function public.${name}(`));
  assert.ok(last('bry_story_choice').includes('story_choice_exclusions') && last('bry_story_choice').includes('story_branch_ok'));
  assert.ok(last('story_admin_ok').includes('admin_code_check'));
  assert.ok(last('story_admin_choices').includes('edit_count') && last('story_admin_choices').includes('display_name as name'));
  assert.ok(last('bry_status').includes("'V.01'"));
  assert.ok(patch.includes("delete from public.story_choices where not biryeong_private.story_branch_ok(branch)"), '비본편 줄 정리');
  // 지난 패치 파일은 old/ 로 옮겨 실수로 다시 돌리지 않게
  for (const f of ['security_patch_D.06.6', 'party_bell_D.06.12', 'story_choice_revision_D.06.15', 'story_admin_repair_D.06.16', 'story_choice_admin_cleanup_D.06.18']) {
    assert.ok(!existsSync(new URL(`../supabase/${f}.sql`, import.meta.url)) && existsSync(new URL(`../supabase/old/${f}.sql`, import.meta.url)), f);
  }
});

test('V.01: 관리자 코드 — 서로 다른 틀린 코드 5번이면 1시간 잠금, 실패는 예외 없이 403/429 로 남긴다', () => {
  const p = read('supabase/v01_patch.sql');
  assert.ok(p.includes("then 100 else 5 end") && p.includes("now() + interval '1 hour'"));
  assert.ok(p.includes("array['ip:' || biryeong_private.ip(), 'all']") && p.includes("array['acct:' || a.id, 'ip:' || ip(), 'all']"));
  assert.ok(p.includes("set_config('response.status', case when r = 'locked' then '429' else '403' end, true)"));
  const fnBody = (name) => { const i = p.indexOf(`function public.${name}(`); return p.slice(i, p.indexOf('end $$;', i)); };
  for (const f of ['story_admin_list', 'story_admin_set', 'story_admin_routes', 'story_admin_route', 'story_admin_names', 'story_admin_choices', 'story_admin_choice_delete']) {
    assert.ok(!fnBody(f).includes("raise exception 'admin code mismatch'"), `${f}: 예외로 실패 기록을 되돌리지 않는다`);
  }
  assert.ok(p.includes("revoke all on function public.story_admin_ok(text) from public, anon, authenticated"));
  const sync = read('sync.js'), auth = read('auth.js');
  assert.ok(sync.includes('관리자 코드를 5번 틀려 1시간 동안 다시 시도할 수 없어요.') && sync.includes('/^rpc\\/story_admin_/.test(path)'));
  assert.ok(auth.includes("c.error === 'admin_locked'"));
});

test('V.01: 접속 주소는 cf-connecting-ip → X-Forwarded-For 첫 항목', () => {
  const p = read('supabase/v01_patch.sql');
  assert.ok(p.includes("j ->> 'cf-connecting-ip'") && p.includes("split_part(coalesce(j ->> 'x-forwarded-for', ''), ',', 1)"));
});

test('V.01: 서버 전체 지우기는 새로 생긴 표까지 비운다', () => {
  const r = read('supabase/reset_all.sql');
  for (const t of ['story_choice_exclusions', 'throttle_windows', 'admin_code_fails', 'admin_code_locks', 'room_bells']) assert.ok(r.includes(`biryeong_private.${t},`), t);
});

test('V.01: 만물 도감은 얻는 곳이 알려진 아이템만 센다', () => {
  const ctx = { window: {} };
  new Function('window', read('codex-data.js'))(ctx.window);
  const items = ctx.window.BIRYEONG_CODEX.items;
  const app = read('app.js');
  const src = app.slice(app.indexOf('function finalItemCounts('), app.indexOf('// 최종 업적: 수집 완료는'));
  const finalItemCounts = new Function(`${src}; return finalItemCounts`)();
  const counted = items.filter(finalItemCounts);
  assert.ok(app.includes('const itemList = (CODEX.items || []).filter(finalItemCounts);'));
  assert.equal(counted.length, items.length - 20, "얻는 곳 없음 19 (괴담 수칙서 포함) + 루트 전용 1");
  for (const id of ['st-dangsan-twig', 'st-ghost-rules', 'st-pass', 'st-light-locket']) assert.ok(!counted.some((x) => x.id === id), id);
  assert.ok(counted.every((x) => x.from && !x.from.includes('아직 알려진 곳이 없다')));
  assert.ok(read('titles-final.js').includes('이벤트 물건은 세지 않는다'));
});

test('V.01: 산출물은 소스에서 다시 만든 것 — 화면 묶음 · 도감 · 화이트 모드', () => {
  const play = read('play/play.js'), codex = read('codex-data.js'), light = read('theme-light.css');
  assert.ok(play.includes('borrowPsychic') && !play.includes('typeof __borrow'));
  assert.ok(codex.includes('무구보관소에서 무구를 일반 강화(10~12)할 때 쓰는 재료(2·3·4개 필요).'));
  assert.ok(light.includes('.party-call-bell'), '일행 호출 종도 화이트 모드');
  const html = read('index.html');
  assert.ok(!/\?v=D\.06/.test(html) && html.includes('?v=V.01'));
});

test('V.01: 매점 판매가는 개척 터 레벨로 — 같은 터 같은 종류는 같은 값, 터가 어려울수록 비싸다', () => {
  const pt = read('systems/play/patches.mjs');
  assert.ok(pt.includes("file: 'game/sell.js'") && pt.includes('const L = Number.isFinite(site.targetStat) ? site.targetStat : 1') && pt.includes('Math.round(8 + L * 2.6)'));
  const csv = read('SELL_PRICES_V01.csv').trim().split('\n').slice(1).map((l) => l.split(','));
  const row = (id) => csv.find((r) => r[0] === id);
  assert.equal(row('brick')[5], row('chwinamul')[5], '벽돌 · 취나물: 같은 진달래 샘터길(9)');
  assert.ok(Number(row('chwinamul')[5]) > Number(row('chwinamul')[4]), '취나물은 올랐다');
  assert.ok(Number(row('stone')[5]) < Number(row('somdari')[5]));
});

test('V.01: 업데이트 노트 창 대신 동아리 창 — 동아리를 골라 일퀘 · 주퀘를 본다', () => {
  const html = read('index.html'), app = read('app.js'), host = read('systems/play/src/usePlayHost.js');
  assert.ok(html.includes('data-menu="clubs"') && !html.includes('data-menu="notes"'));
  assert.ok(app.includes("clubs: () => go('#/clubs')") && app.includes("else if (head === 'clubs') renderClubs();"));
  assert.ok(app.includes('api.clubBoard(c.id)') && app.includes("'club-tabs'"));
  assert.ok(host.includes('clubList: () => CLUBS.map(') && host.includes('clubMine: () => countsRef.current.club?.id ?? null'));
});
