import { asyncHandler } from '../utils/asyncHandler';
import {
  mapAIConversation,
  mapAIConversationSummary,
  mapAssistantMessage,
  mapMaintenanceRecord,
  mapMaintenanceRecommendation,
} from '../utils/mappers';
import {
  cancelAssistantDraft,
  confirmAssistantDraft,
  createConversation,
  deleteConversation,
  getConversation,
  listConversations,
  listSuggestedQuestions,
  sendAssistantMessage,
  updateAssistantDraft,
  type AssistantDraftPatch,
} from '../services/assistant';
import { writeAuditLog } from '../utils/audit';

export const listVehicleConversations = asyncHandler(async (req, res) => {
  const conversations = await listConversations(
    req.user!.id,
    req.params.id,
  );
  res.json({ items: conversations.map(mapAIConversationSummary) });
});

export const createVehicleConversation = asyncHandler(async (req, res) => {
  const body = req.body as { title?: string };
  const conversation = await createConversation(
    req.user!.id,
    req.params.id,
    body.title,
  );
  res.status(201).json(mapAIConversation(conversation, []));
});

export const getAssistantConversation = asyncHandler(async (req, res) => {
  const { conversation, messages } = await getConversation(
    req.user!.id,
    req.params.conversationId,
  );
  res.json(
    mapAIConversation(
      conversation,
      messages.map(mapAssistantMessage),
    ),
  );
});

export const sendAssistantMessageHandler = asyncHandler(async (req, res) => {
  const body = req.body as { content: string };
  const result = await sendAssistantMessage({
    ownerId: req.user!.id,
    conversationId: req.params.conversationId,
    content: body.content,
  });
  res.status(201).json({
    conversation: mapAIConversation(result.conversation, [
      mapAssistantMessage(result.userMessage),
      mapAssistantMessage(result.assistantMessage),
    ]),
    userMessage: mapAssistantMessage(result.userMessage),
    assistantMessage: mapAssistantMessage(result.assistantMessage),
  });
});

export const confirmAssistantDraftHandler = asyncHandler(async (req, res) => {
  const result = await confirmAssistantDraft(
    req.user!.id,
    req.params.messageId,
  );
  await writeAuditLog(
    {
      actorId: req.user!.id,
      action: 'ASSISTANT_DRAFT_CONFIRMED',
      entityType: 'MAINTENANCE_RECORD',
      entityId: String(result.record._id),
      metadata: { messageId: req.params.messageId },
    },
    req,
  );
  res.json({
    record: mapMaintenanceRecord(result.record, {
      recommendation: result.recommendation
        ? mapMaintenanceRecommendation(result.recommendation)
        : null,
    }),
    message: mapAssistantMessage(result.message),
  });
});

export const cancelAssistantDraftHandler = asyncHandler(async (req, res) => {
  const message = await cancelAssistantDraft(
    req.user!.id,
    req.params.messageId,
  );
  res.json({ message: mapAssistantMessage(message) });
});

export const updateAssistantDraftHandler = asyncHandler(async (req, res) => {
  const message = await updateAssistantDraft(
    req.user!.id,
    req.params.messageId,
    req.body as AssistantDraftPatch,
  );
  res.json({ message: mapAssistantMessage(message) });
});

export const deleteConversationHandler = asyncHandler(async (req, res) => {
  const result = await deleteConversation(
    req.user!.id,
    req.params.conversationId,
  );
  res.json(result);
});

export const listSuggestedQuestionsHandler = asyncHandler(async (req, res) => {
  const items = await listSuggestedQuestions(req.user!.id, req.params.id);
  res.json({ items });
});
