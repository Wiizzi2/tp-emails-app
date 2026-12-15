# TP E-mails 1.6.0 · Calma neutra, prazos e avisos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every demand gets a deadline in business hours, with tolerance and lateness visible, under the "Calma neutra" palette, Tabler icons and Apple-style motion, without changing the layout.

**Architecture:** The deadline and the tolerance moment are computed in the database (trigger + `prazo_util`). The app only displays them and checks the clock every 60 s. Visuals are CSS tokens plus an inline SVG sprite. Notifications reuse the main process's `avisar` with a new `demanda_atrasada` event.

**Tech Stack:** Postgres/Supabase (plpgsql, RLS), Electron 33, a single HTML page (template.html + sys.js), Playwright with mocks, local Postgres 16.

**Spec:** `docs/superpowers/specs/2026-12-15-cores-prazos-avisos-design.md`

## Global Constraints

- Business hours: Mon–Fri 09:00–18:00, America/Sao_Paulo. No holidays.

| Urgency | Deadline | Tolerance starts |
|---|---|---|
| Normal | 18:00 on the next business day | 09:00 on the due day |
| Hoje | 17:00 the same day (if opened after 16:00 → 17:00 the next business day) | 1 h before |
| Urgente | 2 business hours | 30 min before |
| TP Select | same as Normal | same as Normal |

- Publishable key only. Nothing loaded online: icons are embedded.
- The layout does not change. The generated e-mails do not change.
- Red only for "atrasada" and "recado obrigatório". The orange `#F2A100` is removed.
- `06` requires `05`. It must not run in production without Gab's "sim".
- Motion: transitions only (no keyframes in states), `--ease-out cubic-bezier(.23,1,.32,1)`, 100/200/280 ms, `prefers-reduced-motion` → opacity only.

## Review Focus

1. **Demand opened outside business hours** (Saturday, 19:00): the clock starts at 09:00 on the next business day. Test it in cen6.
2. **A 1.5.0 client opening a demand without `urgencia`**: it gets 'normal' and a deadline. Test it in cen6.
3. **Consultant trying to change the urgency or the pause through the API**: refused by RLS. Test it in cen6.
4. **PC asleep for hours** and then woken up: the late-demand popup appears once per demand, not a burst of repeated popups. Test it in t37 with the clock moved forward 5 h.
5. **Concluded or cancelled demand that was paused**: it does not count as late and leaves the block. Test it in cen6 and t37.

---

### Task 1: Database — `06_prazos_urgencia.sql`

**Files:**
- Create: `supabase/06_prazos_urgencia.sql`
- Test: `/tmp/cen6.sql`

**Interfaces — Produces:**
- columns on `tarefas`:

| Column | Type | Detail |
|---|---|---|
| `urgencia` | text | default 'normal' |
| `prazo` | timestamptz | |
| `alerta_em` | timestamptz | |
| `pausada_em` | timestamptz | |
| `pausa_seg` | int | default 0 |

- `biz_norm(timestamptz)`, `biz_add(timestamptz, int)`, `biz_secs(timestamptz, timestamptz) returns int`;
- `prazo_util(inicio timestamptz, urg text, pausa int) returns timestamptz`;
- `alerta_util(prazo timestamptz, urg text) returns timestamptz`;
- BEFORE trigger `antes_prazo`:
  - insert: always computes prazo and alerta;
  - update of `urgencia` or `pausada_em`: accumulates `pausa_seg` and recomputes;
  - ignores client-written prazo and alerta values;
- AFTER UPDATE trigger `apos_prazo`: writes a note in `demanda_notas`: "Mudou a urgência para X.", "Pausou: aguardando terceiros.", "Retomou o prazo.";
- `apos_nota` extended: a reply from the creator while paused clears `pausada_em`;
- backfill of open tasks.

**Steps:**
- [ ] Write cen6 asserting (dates fixed by passing `inicio` directly to the functions):
  - Mon 10:00 Normal → Tue 18:00, alert Tue 09:00;
  - Fri 17:50 Normal → Mon 18:00;
  - Sat 11:00 Normal → Tue 18:00;
  - Mon 15:00 Hoje → Mon 17:00, alert 16:00;
  - Mon 16:30 Hoje → Tue 17:00;
  - Mon 17:00 Urgente → Tue 10:00, alert 09:30;
  - Fri 17:30 Urgente → Mon 10:30;
  - pause of 3600 s on Mon 10:00 Normal → Wed 10:00;
  - biz_secs(Mon 17:00, Tue 10:00) = 7200.
- [ ] Add RLS checks to cen6:
  - consultant inserts without urgencia → normal, prazo not null;
  - consultant sending prazo='2000-01-01' → recomputed;
  - consultant update of urgencia → 0 rows;
  - ADM changes to urgente → note created and prazo recomputed;
  - ADM pauses then the consultant replies → pausada_em null and pausa_seg > 0.
- [ ] Run against a fresh local base (stub_real, 01, 02, 03, 04, 05, 06); see it fail before 06 exists.
- [ ] Implement 06 (idempotent, `create or replace`, `add column if not exists`).
- [ ] Run cen6 → all `ok`. Run cen4 and cen5 again → unchanged. Run 06 twice → no error.
- [ ] Commit.

### Task 2: Backend + preload

**Files:**
- Modify: `src/backend.js`
- Modify: `src/preload.js`

**Interfaces — Produces (tpSys):**
- `abrirDemanda({..., urgencia})`
- `mudarUrgencia(id, urg)`
- `pausarDemanda(id)`
- `retomarDemanda(id)`
- `fila` and `demandas` return `urgencia, prazo, alerta_em, pausada_em`
- error "Só a Administração muda a urgência ou pausa o prazo."

**Steps:**
- [ ] Add the fields to the selects.
- [ ] Add the three functions (update of the matching column).
- [ ] Expose them in preload.
- [ ] Smoke test under xvfb (bridge lists the functions).
- [ ] Commit.

### Task 3: Visual — tokens, icons, Apple touch (template.html + sys.js CSS)

**Files:**
- Modify: `/home/claude/tp-emails/template.html` (:root, body, buttons, steps, hero)
- Modify: `/home/claude/tp-emails/sys.js` (CSS block + `ico(name)` helper + sprite)

**Interfaces — Produces:**
- `ico(n: string) → '<svg class="ic"><use href="#i-n"/></svg>'`
- classes for clock states: `.sx-clk.ok | .warn | .bad | .pause | .done`
- variables `--act --act-soft --act-ink --warn-soft --warn-ink --bad --bad-soft --bad-ink --ok-soft --ok-ink --ease-out --t-fast --t-ui --t-sheet`

**Steps:**
- [ ] Replace :root with the tokens from the spec (5.1) and remove the `radial-gradient` from body.
- [ ] The three navy headers become `--panel` with a border.
- [ ] Sprite with about 25 Tabler outline icons (MIT; paths copied into the HTML), stroke 1.75.
- [ ] Apple touch (5.8):
  - `:active` press, with hover gated;
  - transitions;
  - dock with `transform-origin` at the bottom right;
  - translucent material with `@supports` and the reduced-transparency and more-contrast fallbacks;
  - per-size tracking;
  - `tabular-nums`;
  - reduced motion.
- [ ] Badges: blue `--act` by default; `.bad` only with lateness or a mandatory recado.
- [ ] Playwright screenshots, light and dark, of steps, Fila, Demandas, client tab and dock. Look at them; there must be no `#F2A100` and no `radial-gradient`, checked by grep in t37.
- [ ] Commit.

### Task 4: Deadlines in the UI

**Files:**
- Modify: `/home/claude/tp-emails/sys.js`
- Test: `/tmp/t37.js` (Playwright + mock2 with injected clock)

**Interfaces:**
- Consumes: Task 2 fields and functions; `ico`; the `.sx-clk` classes.
- Produces:
  - `relogio(t, agora) → {cls, txt}`, with texts "vence 17:00", "vence amanhã 18:00", "vence sex 18:00", "atrasada há 40 min", "aguardando terceiros", "concluída";
  - `emAberto(lista)` → ordered block HTML;
  - 60 s tick → `atualizarRelogios()`.

**Steps:**
- [ ] Write t37:
  - Fernanda opens a demand with "Hoje", and the clock shows "vence 17:00";
  - clock at 16:10 → `.warn` and the amber bar "1 vence hoje" in Gustavo's Fila;
  - 17:41 → `.bad` "atrasada há 41 min", the popup opens once, and after one more tick no second one;
  - Gustavo pauses → "aguardando terceiros", not late;
  - Gustavo changes to Urgente → note in the follow-up;
  - Rafael does not see the urgency control;
  - client tab shows the clock;
  - the badge turns red only when something is late;
  - 5 h jump → a single popup per demand.
- [ ] Run → fail.
- [ ] Implement:
  - urgency selector with 3 options and a one-line explanation each (default Normal);
  - "Em aberto com você" block at the top of Fila and Demandas;
  - amber bar;
  - "Aguardando terceiros" checkbox in "Dar seguimento" and a "Retomar o prazo" button;
  - "Urgência" select only for ADM;
  - late popup reusing the mandatory modal, with `localStorage` `tp-atraso-visto` per user;
  - `tpApp.avisos` sends `atrasadas`.
- [ ] t37 passes; t20n, t28, t31, t34 and t36 still pass.
- [ ] Commit.

### Task 5: Main process — red level

**Files:**
- Modify: `src/main.js`
- Create: `src/badge-red.png`

**Interfaces:**
- Consumes: `tpApp.avisos({total, atrasadas, obrigatorio})`.
- Produces: event `demanda_atrasada` → notification + show window; red overlay badge when `atrasadas+obrigatorio > 0`.

**Steps:**
- [ ] Implement.
- [ ] Smoke under xvfb: `avisos` with atrasadas=1 → overlay uses badge-red.
- [ ] Version 1.6.0 in package.json.
- [ ] Build index.html, obfuscate, run the Electron smoke.
- [ ] Commit.

### Task 6: Package and document

- [ ] Zip TP-E-mails-1.6.0 (without config.json and 02), with the updated LEIA-ME: 05 before 06.
- [ ] Update GUIA-CONFIGURAR-BASE.md and the project doc `claude/tp-emails-areas-demandas-chat.md` (1.6.0 section).
- [ ] Commit; deliver the zip and screenshots to Gab.
