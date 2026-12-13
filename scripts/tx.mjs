// Print a transaction's status and execution result: node scripts/tx.mjs <hash>
import { reader } from './net.mjs';
const t = await reader().getTransaction({ hash: process.argv[2] });
console.log(t.statusName, t.txExecutionResultName, 'round', t.lastRound?.round, 'votes', JSON.stringify(t.lastRound?.validatorVotesName || t.lastRound?.votesCommitted || ''));
