# Verificação das máquinas de estado

Os testes BFS em `tests/formal/state-machines-formal.test.ts` chamam as seis máquinas
de produção. Os modelos TLA+ usam domínios finitos para checar segurança e
progresso sob interleavings. Cada `.cfg` define os limites e as propriedades do modelo.

| Modelo | Transições e limites |
| --- | --- |
| `EdgeCache` | Duas leituras concorrentes, revisão que pode diminuir após restauração, janela de frescor, bypass e armazenamento. Cada requisição modela até um motivo de bypass ou defeito de resposta. O teste TypeScript combina os motivos e percorre as transições do ponteiro. O Cache API não oferece comparação e gravação atômicas entre isolates. A fusão modelada compara confirmações observadas. |
| `IngestionScheduler` | Ativação, adoção de alarme anterior ao journal, reentrega antecipada, reserva antes de I/O, término, interrupção e reativação. Os ticks representam relações de ordem e dias de oito unidades. A produção preserva o calendário UTC e usa atrasos de 5, 10 e 20 minutos. |
| `CaixaFetchAndGenerator` | Respostas HTTP classificadas, inclusive 304 sem cópia local, atrasos de retry em unidades abstratas, rejeição de respostas obsoletas do formulário e busca limitada de apostas únicas. O progresso pressupõe que uma transição continuamente habilitada acabe sendo executada. |

`api-request-fsm.ts` e `subprocess-fsm.ts` também são cobertos pelo teste BFS.
A inspeção de `lib/` encontrou estados de infraestrutura nos adaptadores de
cache e banco e nas filas de logs e auditoria. Os testes de integração exercitam
concorrência, rollback e descarregamento das filas.

## Execução local

Use Java 11 ou superior e obtenha o arquivo `tla2tools.jar` de uma
[versão publicada pelo projeto TLA+](https://github.com/tlaplus/tlaplus/releases).
Rode o TLC com um worker para a verificação de propriedades temporais.

```sh
cd docs/formal
java -cp /path/to/tla2tools.jar tlc2.TLC -workers 1 EdgeCache
java -cp /path/to/tla2tools.jar tlc2.TLC -workers 1 IngestionScheduler
java -cp /path/to/tla2tools.jar tlc2.TLC -workers 1 CaixaFetchAndGenerator
```

Na raiz do repositório, execute
`bun run test -- --run tests/formal/state-machines-formal.test.ts`.
