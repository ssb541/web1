# 랭킹 · 연합 레이드를 실시간으로 연결하기 (Supabase)

지금은 `config.js` 가 비어 있어서 **모의 서버(내 브라우저 저장소)** 로 동작해요. 혼자 해 볼 땐 에러 없이 바로 쓸 수 있어요.
모든 사람이 같은 랭킹·같은 레이드 보스를 보게 하려면 아래 4단계만 하세요. (무료 플랜으로 충분)

## 1. 프로젝트 만들기
[supabase.com](https://supabase.com) 에서 새 프로젝트를 만듭니다.

## 2. 테이블 만들기
**SQL Editor** 에 아래 전체를 붙여넣고 **Run** 하세요.

```sql
-- 랭킹
create table mw_scores (
  id bigint generated always as identity primary key,
  board text not null,                                   -- 'all' 또는 'daily:YYYYMMDD'
  nick text not null check (char_length(nick) between 1 and 12),
  day int not null check (day between 1 and 99),
  kills int not null check (kills between 0 and 99999),
  rep int not null,
  deck jsonb not null,
  created_at timestamptz not null default now()
);
create index on mw_scores (board, day desc, kills desc);

-- 연합 레이드 한 번의 타격
create table mw_raid_hits (
  id bigint generated always as identity primary key,
  raid_id text not null,
  nick text not null check (char_length(nick) between 1 and 12),
  damage int not null check (damage between 0 and 60000),
  deck jsonb not null,
  created_at timestamptz not null default now()
);
create index on mw_raid_hits (raid_id, nick);

-- 권한: 누구나 읽기 + 등록만 (수정·삭제 불가)
alter table mw_scores enable row level security;
alter table mw_raid_hits enable row level security;
create policy "scores read"  on mw_scores    for select to anon using (true);
create policy "scores add"   on mw_scores    for insert to anon with check (true);
create policy "hits read"    on mw_raid_hits for select to anon using (true);
create policy "hits add"     on mw_raid_hits for insert to anon with check (true);

-- 레이드 집계 (닉네임별 누적 / 전체 누적)
create view mw_raid_totals as
  select raid_id, nick, sum(damage)::bigint as total, count(*)::bigint as hits,
         (array_agg(deck order by created_at desc))[1] as deck
  from mw_raid_hits group by raid_id, nick;
create view mw_raid_sum as
  select raid_id, sum(damage)::bigint as total from mw_raid_hits group by raid_id;
grant select on mw_raid_totals, mw_raid_sum to anon;
```

## 3. 키 복사하기
**Project Settings → API** 에서 두 값을 복사해요.
- **Project URL** (예: `https://abcdxyz.supabase.co`)
- **anon public** 키

## 4. `config.js` 채우기
```js
window.MW_CONFIG = {
  SUPABASE_URL: 'https://abcdxyz.supabase.co',
  SUPABASE_ANON_KEY: '여기에 anon public 키',
  RAID_ID: 'season1',
};
```
저장하고 다시 배포하면 끝이에요. 랭킹/레이드 창 제목 옆 배지가 **모의 서버 → ● 실시간** 으로 바뀌어요.
요청이 실패하면(네트워크 문제 등) 자동으로 모의 서버로 돌아가서 게임이 멈추지 않아요.

## 참고
- `anon` 키는 공개돼도 되는 키예요. 위 정책 덕분에 **읽기와 새 기록 등록만** 가능해요.
- 레이드를 새로 시작하려면 `RAID_ID` 를 `season2` 처럼 바꾸세요. 보스 HP(100,000)는 `core.js` 의 `RAID_HP` 입니다.
- 지금 구조는 클라이언트가 점수를 직접 보내서, 마음먹고 조작하는 사람까지는 막지 못해요. 친구들끼리 즐기는 용도엔 충분하고, 공개 서비스로 키우려면 Supabase Edge Function 에서 전투를 검증하도록 바꾸는 걸 추천해요.
