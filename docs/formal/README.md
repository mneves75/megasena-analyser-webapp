# Verificação das máquinas de estado

Os testes BFS em `tests/formal/state-machines-formal.test.ts` chamam as quatro máquinas
de produção. Os modelos TLA+ usam domínios finitos para checar segurança e
progresso sob interleavings. Cada `.cfg` define os limites e as propriedades do modelo.

| Modelo | Transições e limites |
| --- | --- |
| `EdgeCache` | Duas leituras concorrentes, revisão que pode diminuir após restauração, janela de frescor, bypass e armazenamento. Cada requisição modela até um motivo de bypass ou defeito de resposta. O teste TypeScript combina os motivos e percorre as transições do ponteiro. O Cache API não oferece comparação e gravação atômicas entre isolates. A fusão modelada compara confirmações observadas. |
| `IngestionScheduler` | Entrega do alarme nativo (que o consome), atualização iniciada à mão, ativação, adoção de alarme anterior ao journal, reentrega antecipada, reserva antes de I/O, término, interrupção e reativação. Os ticks representam relações de ordem e dias de oito unidades. A produção preserva o calendário UTC e usa atrasos de 5, 10 e 20 minutos. |
| `CaixaFetchAndGenerator` | Respostas HTTP classificadas, inclusive 304 sem cópia local, atrasos de retry em unidades abstratas, rejeição de respostas obsoletas do formulário e busca limitada de apostas únicas. O progresso pressupõe que uma transição continuamente habilitada acabe sendo executada. |

O limite de requisições não tem máquina própria: é uma contagem em SQL por visitante e
janela, verificada por propriedade em `tests/properties/rate-limit.property.test.ts`.
A inspeção de `lib/` encontrou estados de infraestrutura nos adaptadores de
cache e banco e nas filas de logs e auditoria. Os testes de integração exercitam
concorrência, rollback e descarregamento das filas.

## Execução local

```sh
bun run test:formal
```

O comando usa o `tla`, um verificador TLA+ em TypeScript, e não precisa de Java. O
`bun run gate` e o CI o executam. O `everystate` aceita os mesmos arquivos e serve
de conferência independente.

Na raiz do repositório, execute
`bun run test -- --run tests/formal/state-machines-formal.test.ts`.

## O que a verificação já encontrou

- **2.1.0, `IngestionScheduler`.** `Armed` falhava em sete passos: ativar, vencer, iniciar uma
  atualização à mão, vencer a retentativa, entregar o alarme (consumido, pois só aguardava a
  atualização em curso) e a atualização falhar. Não sobrava alarme e o site parava de se
  atualizar até o objeto reiniciar. Agora um alarme que encontra uma atualização em curso agenda
  outra checagem em um minuto. Regressão: cenário `overlap` em `tests/cloudflare/scheduler-runtime.ts`.
