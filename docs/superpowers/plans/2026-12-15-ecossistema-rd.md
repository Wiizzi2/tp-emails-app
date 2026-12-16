# Ecossistema TP 2.0 Implementation Plan

**Goal:** RD e E-mails no mesmo programa, com o mesmo cliente.
**Architecture:** `src/eco/` é a página da janela; `src/app/index.html` (E-mails, intacto) roda num WebContentsView ao lado do menu. O processo principal liga as duas. Regras no Postgres (RPC + RLS).
**Tech Stack:** Electron 33, Supabase, JS puro.
**Spec:** ../specs/2026-12-15-ecossistema-rd-design.md

## Global Constraints
- `src/app/index.html` não muda. Nada carregado online. A página nunca vê chave nem sessão.
- Animar só `transform` e `opacity`; respeitar `prefers-reduced-motion`.

## Review Focus
1. Consultor tenta cadastrar ou mandar e-mail para CNPJ de colega → aviso, sem mostrar dados.
2. Base sem o 07 → E-mails funciona, RD explica.
3. Recado obrigatório chega com o RD aberto → a tela de E-mails aparece.
4. Cliente do dia a dia recebe boleto → não entra no RD.
5. Duas pessoas mexem no mesmo cartão → a tela atualiza sozinha.

## Tasks
- [x] 1 · `supabase/07_rd.sql` + `supabase/testes/cen7_rd.sql`. RPCs: `rd_cadastrar(p jsonb)`, `rd_mover(p_cliente,p_etapa,p_retorno,p_texto,p_tipo)`, `rd_distribuir(p_cliente,p_consultor)`, `rd_declinar(p_cliente,p_motivo)`, `rd_reabrir(p_cliente)`, `rd_ganhar(p_cliente)`, `rd_salvar(p_cliente,p)`, `rd_excluir(p_cliente)`, `rd_equipe()`, `rd_equipe_salvar(p)`.
- [x] 2 · `src/backend.js`: funções `rd*` e evento `rd`. `src/main.js`: duas telas, `eco:abrir-email {cliente, modelo, dados}`. `src/eco-preload.js`.
- [x] 3 · `src/eco/index.html`, `eco.css`, `eco.js`, `img/`, `fonts/`.
- [x] 4 · Nome, instalador, DMG por arquitetura (correção 1.6.1), LEIA-ME.
- [x] 5 · Testes: SQL, telas com base simulada, Electron real, regressão do E-mails.
