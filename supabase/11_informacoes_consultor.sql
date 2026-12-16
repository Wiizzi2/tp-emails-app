-- =====================================================================
-- Ecossistema TP 2.6 · informações do SDR para o consultor: idades, dependentes e informações adicionais
-- Requer 01 a 10. Pode rodar mais de uma vez. Não mexe em nenhum cliente; quem ainda estiver na 2.5 continua trabalhando.
-- =====================================================================
create or replace function public.rd_limpa(p jsonb) returns jsonb language plpgsql immutable as $$
declare o jsonb := '{}'; k text;
begin
  foreach k in array array['tipo','vidas','plano_hoje','custo_hoje','reajuste','decisor','incomodo','origem','indicador','validade','vigencia','reuniao','numero','valor','idades','dependentes'] loop
    if p ? k then o := o || jsonb_build_object(k, left(trim(coalesce(p->>k,'')), 200)); end if;
  end loop;
  if p ? 'adicional' then o := o || jsonb_build_object('adicional', left(trim(coalesce(p->>'adicional','')), 1500)); end if;
  if jsonb_typeof(p->'opc') = 'object' then
    o := o || jsonb_build_object('opc', (select coalesce(jsonb_object_agg(left(e.key,40), left(coalesce(e.value,''),300)), '{}') from jsonb_each_text(p->'opc') e));
  end if;
  if jsonb_typeof(p->'proposta') = 'object' then o := o || jsonb_build_object('proposta', public.rd_opcao(p->'proposta')); end if;
  if jsonb_typeof(p->'opcoes') = 'array' then
    o := o || jsonb_build_object('opcoes', (select coalesce(jsonb_agg(public.rd_opcao(x.v) order by x.n), '[]') from jsonb_array_elements(p->'opcoes') with ordinality x(v,n) where x.n <= 8 and jsonb_typeof(x.v) = 'object'));
  end if;
  return o;
end $$;
notify pgrst, 'reload schema';
