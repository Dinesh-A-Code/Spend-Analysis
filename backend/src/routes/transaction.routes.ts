import { Router } from 'express';
import { TransactionController } from '../controllers/transaction.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';

const router = Router();

router.use(authenticateToken);

router.get('/', TransactionController.getTransactions);
router.post('/import', TransactionController.importStatement);
router.post('/import/finish', TransactionController.finishImport);
router.post('/alerts', TransactionController.addAlerts);
router.post('/', TransactionController.addManual);
router.get('/anchor', TransactionController.getAnchor);
router.get('/statement-summary', TransactionController.getStatementSummary);
router.get('/:id', TransactionController.getTransactionById);

export default router;
