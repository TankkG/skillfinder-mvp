import { Router } from 'express';
import { requireAuth, requireRole } from '../middlewares/auth';
import { validate } from '../middlewares/validate';
import { writeLimiter } from '../middlewares/rateLimit';
import {
  cancelAssistantDraftHandler,
  confirmAssistantDraftHandler,
  createVehicleConversation,
  deleteConversationHandler,
  getAssistantConversation,
  listSuggestedQuestionsHandler,
  listVehicleConversations,
  sendAssistantMessageHandler,
  updateAssistantDraftHandler,
} from '../controllers/assistantController';
import {
  assistantMessageParamsSchema,
  assistantMessageSchema,
  conversationIdParamsSchema,
  createConversationSchema,
  updateAssistantDraftSchema,
  vehicleIdParamsSchema,
} from '../validators/vehicles';

const router = Router();

router.use(requireAuth, requireRole('CLIENT'));

router.get(
  '/vehicles/:id/conversations',
  validate({ params: vehicleIdParamsSchema }),
  listVehicleConversations,
);
router.post(
  '/vehicles/:id/conversations',
  writeLimiter,
  validate({ params: vehicleIdParamsSchema, body: createConversationSchema }),
  createVehicleConversation,
);
router.get(
  '/vehicles/:id/suggestions',
  validate({ params: vehicleIdParamsSchema }),
  listSuggestedQuestionsHandler,
);
router.get(
  '/conversations/:conversationId',
  validate({ params: conversationIdParamsSchema }),
  getAssistantConversation,
);
router.delete(
  '/conversations/:conversationId',
  writeLimiter,
  validate({ params: conversationIdParamsSchema }),
  deleteConversationHandler,
);
router.post(
  '/conversations/:conversationId/messages',
  writeLimiter,
  validate({
    params: conversationIdParamsSchema,
    body: assistantMessageSchema,
  }),
  sendAssistantMessageHandler,
);
router.patch(
  '/messages/:messageId/draft',
  writeLimiter,
  validate({
    params: assistantMessageParamsSchema,
    body: updateAssistantDraftSchema,
  }),
  updateAssistantDraftHandler,
);
router.post(
  '/messages/:messageId/confirm',
  writeLimiter,
  validate({ params: assistantMessageParamsSchema }),
  confirmAssistantDraftHandler,
);
router.post(
  '/messages/:messageId/cancel',
  writeLimiter,
  validate({ params: assistantMessageParamsSchema }),
  cancelAssistantDraftHandler,
);

export default router;
