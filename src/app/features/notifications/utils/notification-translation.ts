import {
  HR_REQUEST_TYPE_LABELS,
  type HrRequestType,
} from '@features/hr-requests/models/hr-request.model';

/**
 * Normaliza los textos de notificación antes de pintarlos.
 *
 * El backend puede enviar los textos en inglés o, en despliegues anteriores,
 * en español con la terminología antigua. Aquí se convierten al español y se
 * garantiza el término vigente: Capital Humano (CCHH).
 */

const CAPITAL_HUMAN_LABEL = 'Capital Humano (CCHH)';
const CAPITAL_HUMAN_LABEL_LOWER = 'capital humano (CCHH)';

const TITLE_TRANSLATIONS: Record<string, string> = {
  'New Human Capital (CCHH) request': `Nueva solicitud de ${CAPITAL_HUMAN_LABEL}`,
  'Request approved': 'Solicitud aprobada',
  'Request rejected': 'Solicitud rechazada',
  'Nueva solicitud de RRHH': `Nueva solicitud de ${CAPITAL_HUMAN_LABEL}`,
};

const CREATED_MESSAGE_PATTERN = /^(.+) submitted a (VACATION|PERMISSION) request\.$/;
const DECISION_MESSAGE_PATTERN = /^Your (VACATION|PERMISSION) request was (approved|rejected)\.$/;
const EVENT_TITLE_PATTERN = /^New event: (.+)$/;
const EVENT_MESSAGE_PATTERN = /^You have been invited to the event "(.+)"\.$/;
const LEGACY_CREATED_PATTERN = /^(.+) envió una solicitud de (VACATION|PERMISSION)\.$/;
const LEGACY_DECISION_PATTERN =
  /^Tu solicitud de (VACATION|PERMISSION) fue (aprobada|rechazada)\.$/;

function translateRequestType(type: string): string {
  return HR_REQUEST_TYPE_LABELS[type as HrRequestType]?.toLowerCase() ?? type.toLowerCase();
}

/** Aplica la terminología actual aunque el texto ya estuviera en español. */
function normalizeTerminology(text: string): string {
  return text
    .replace(/Recursos Humanos/g, CAPITAL_HUMAN_LABEL)
    .replace(/recursos humanos/g, CAPITAL_HUMAN_LABEL_LOWER)
    .replace(/\bRRHH\b/g, CAPITAL_HUMAN_LABEL)
    .replace(/\bRH\b/g, CAPITAL_HUMAN_LABEL);
}

function translateCreatedMessage(author: string, type: string): string {
  return `${author} envió una solicitud de ${translateRequestType(type)}.`;
}

function translateDecisionMessage(type: string, status: string): string {
  const translatedStatus =
    status === 'approved' || status === 'aprobada' ? 'aprobada' : 'rechazada';
  return `Tu solicitud de ${translateRequestType(type)} fue ${translatedStatus}.`;
}

export function translateNotificationTitle(title: string): string {
  const translated = TITLE_TRANSLATIONS[title];
  if (translated) {
    return translated;
  }

  const event = EVENT_TITLE_PATTERN.exec(title);
  if (event) {
    return `Nuevo evento: ${event[1]}`;
  }

  return normalizeTerminology(title);
}

export function translateNotificationMessage(message: string): string {
  const created = CREATED_MESSAGE_PATTERN.exec(message);
  if (created) {
    return translateCreatedMessage(created[1], created[2]);
  }

  const decision = DECISION_MESSAGE_PATTERN.exec(message);
  if (decision) {
    return translateDecisionMessage(decision[1], decision[2]);
  }

  const event = EVENT_MESSAGE_PATTERN.exec(message);
  if (event) {
    return `Has sido invitado al evento "${event[1]}".`;
  }

  const legacyCreated = LEGACY_CREATED_PATTERN.exec(message);
  if (legacyCreated) {
    return translateCreatedMessage(legacyCreated[1], legacyCreated[2]);
  }

  const legacyDecision = LEGACY_DECISION_PATTERN.exec(message);
  if (legacyDecision) {
    return translateDecisionMessage(legacyDecision[1], legacyDecision[2]);
  }

  return normalizeTerminology(message);
}
