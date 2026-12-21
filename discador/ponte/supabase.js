'use strict';
// Acesso ao Supabase. A chave secreta (service_role) só existe aqui, no servidor.
// posso_ouvir roda com o JWT de quem pediu (a regra depende de auth.uid()), nunca com a chave secreta.
const { createClient } = require('@supabase/supabase-js');

function criarBase({ url, chaveSecreta, chavePublica, criarCliente = createClient, log = () => {} }) {
  const opcoes = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const adm = criarCliente(url, chaveSecreta, opcoes);
  const ok = ({ data, error }) => { if (error) throw new Error(error.message || 'erro do Supabase'); return data; };

  return {
    async usuario(jwt) {
      if (!jwt) return null;
      const { data, error } = await adm.auth.getUser(jwt);
      if (error || !data?.user?.id) return null;
      return { id: data.user.id };
    },
    async perfil(id) {
      return ok(await adm.from('perfis').select('id,ativo,ramal,did,papel').eq('id', id).maybeSingle());
    },
    async perfisComRamal() {
      return ok(await adm.from('perfis').select('id,ativo,ramal,did,papel').not('ramal', 'is', null));
    },
    async possoOuvir(jwt, id) {
      const comoEla = criarCliente(url, chavePublica, { ...opcoes, global: { headers: { Authorization: `Bearer ${jwt}` } } });
      const { data, error } = await comoEla.rpc('posso_ouvir', { p_id: id });
      if (error) { log('posso_ouvir: ' + error.message); return false; }
      return data === true;
    },
    async ligacaoCentral(id, atendeu, fim, gravacao) {
      ok(await adm.rpc('ligacao_central', { p_id: id, p_atendeu: atendeu, p_fim: fim, p_gravacao: gravacao }));
    },
    async gravacaoDe(id) {
      return ok(await adm.from('ligacoes').select('gravacao,apagar_em').eq('id', id).maybeSingle());
    },
    async vencidas(hoje) {
      return ok(await adm.from('ligacoes').select('id,gravacao').not('gravacao', 'is', null).lte('apagar_em', hoje).limit(5000));
    },
    async esquecerGravacoes(ids) {
      for (let i = 0; i < ids.length; i += 200) ok(await adm.from('ligacoes').update({ gravacao: null }).in('id', ids.slice(i, i + 200)));
    },
    async quemLigou(numero, desde) {
      const l = ok(await adm.from('ligacoes').select('quem,inicio').eq('numero', numero).gte('inicio', desde.toISOString()).order('inicio', { ascending: false }).limit(50));
      return l.map((x) => x.quem);
    },
    async autorizar(id, ramal, numero) {
      return ok(await adm.rpc('ligacao_autorizar', { p_id: id, p_ramal: ramal, p_numero: numero })) === true;
    },
    async entrada(numero, did, ramalPadrao) {
      return ok(await adm.rpc('ligacao_entrada', { p_numero: numero, p_did: did, p_ramal: ramalPadrao })) || null;
    },
    async entradaAtendeu(id, ramal, atendeu) {
      return ok(await adm.rpc('ligacao_entrada_atendeu', { p_id: id, p_ramal: ramal, p_atendeu: atendeu })) === true;
    },
    async abertas(antesDe) {
      return ok(await adm.from('ligacoes').select('id,inicio').eq('canal', 'central').is('fim', null).lt('inicio', antesDe.toISOString()).limit(500));
    },
    // mudanças em perfis (precisa de perfis na publicação supabase_realtime: supabase/21_discador_central.sql)
    assinarPerfis(cb) {
      const canal = adm.channel('ponte-perfis')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'perfis' }, (p) => cb(p))
        .subscribe((estado) => log('realtime perfis: ' + estado));
      return () => { adm.removeChannel(canal); };
    },
  };
}

module.exports = { criarBase };
