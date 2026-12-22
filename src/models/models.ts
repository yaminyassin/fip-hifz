import { Timestamp } from "firebase/firestore";

export type AppConfigPreviousQuestions = {
  id: string;
  previous_questions: number[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

/**
 * Marks are not here: their shape is in each event's config, see
 * src/evaluation/types.ts.
 */

export type Participant = {
  id: string;
  name: string;
  age: number;
  country: string;
  category: string;
  school: string;
  scheduled: string; // the session, e.g. "S6: Saturday afternoon", or a number
  isDone: boolean;
  isActive: boolean;
  flag: string; // flag emoji of the country (auto-derived from country name)
  parentsName: string;
  phoneNum: string;
  email?: string;
  photo?: string; // Legacy inline base64 photo (new writes store photos in participantPhotos/{id})
  hasPhoto?: boolean; // True when a photo exists in events/{eventId}/participantPhotos/{id}
  assignedQuestions: number[]; // page numbers, one per question
  activeQuestion: number; // The page number the participant is currently reciting
  evaluationStarted?: boolean;
};

export type Jury = {
  id: string;
  name: string;
  currentQuestion: number;
  hasFinishedEvaluating: boolean;
  isActive: boolean;
};
