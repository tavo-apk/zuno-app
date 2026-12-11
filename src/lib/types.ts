export type Profile = { id: string; display_name: string }

export type Group = {
  id: string
  name: string
  emoji: string
  invite_code: string
  streak: number
  best_streak: number
  last_completed_date: string | null
  created_by: string
}

export type Mission = {
  id: string
  group_id: string
  mission_date: string
  title: string
  description: string
  kind: 'photo' | 'question'
  emoji: string
  completed_at: string | null
}

export type Submission = {
  id: string
  mission_id: string
  group_id: string
  user_id: string
  photo_path: string | null
  answer_text: string | null
  status: 'pending' | 'approved' | 'rejected'
  created_at: string
}

export type Vote = {
  submission_id: string
  voter_id: string
  approve: boolean
}
