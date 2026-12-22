import { Timestamp } from "firebase/firestore";

export type AppConfigPreviousQuestions = {
  id: string;
  previous_questions: number[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};

export type Participant = {
  id: string;
  name: string;
  age: number;
  country: string;
  category: string;
  school: string;
  scheduled: string;
  isDone: boolean;
  isActive: boolean;
  flag: string;
  parentsName: string;
  phoneNum: string;
  email?: string;
  photo?: string; // Legacy inline base64 photo (new writes store photos in participantPhotos/{id})
  hasPhoto?: boolean;
  assignedQuestions: number[];
  activeQuestion: number;
  evaluationStarted?: boolean;
};

export type Jury = {
  id: string;
  name: string;
  currentQuestion: number;
  hasFinishedEvaluating: boolean;
  isActive: boolean;
};
