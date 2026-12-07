
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "admin_audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"id": number,"target": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: never,"target"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "admin_audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"ai_usage": {
                  Row: {
                    "action": string,"assistant_id": string | null,"created_at": string,"id": number,"input_tokens": number,"learner_id": string | null,"model": string | null,"output_tokens": number,"owner_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"assistant_id"?: string | null,"created_at"?: string,"id"?: never,"input_tokens"?: number,"learner_id"?: string | null,"model"?: string | null,"output_tokens"?: number,"owner_id": string,"status"?: string
                  }
                  Update: {
                    "action"?: string,"assistant_id"?: string | null,"created_at"?: string,"id"?: never,"input_tokens"?: number,"learner_id"?: string | null,"model"?: string | null,"output_tokens"?: number,"owner_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_usage_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ai_usage_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"assistants_config": {
                  Row: {
                    "daily_limit": number,"effort": string,"enabled": boolean,"id": string,"model": string,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_limit"?: number,"effort"?: string,"enabled"?: boolean,"id": string,"model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "daily_limit"?: number,"effort"?: string,"enabled"?: boolean,"id"?: string,"model"?: string,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "assistants_config_updated_by_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"content_reports": {
                  Row: {
                    "created_at": string,"details": string,"id": string,"learner_id": string | null,"reason": string,"reporter_id": string,"resolved_at": string | null,"resolved_by": string | null,"status": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string,"id"?: string,"learner_id"?: string | null,"reason": string,"reporter_id": string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string,"id"?: string,"learner_id"?: string | null,"reason"?: string,"reporter_id"?: string,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_reports_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_reports_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "assistant_id": string,"created_at": string,"id": string,"learner_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assistant_id": string,"created_at"?: string,"id"?: string,"learner_id": string,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "assistant_id"?: string,"created_at"?: string,"id"?: string,"learner_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_assistant_id_fkey"
      columns: ["assistant_id"]
isOneToOne: false
      referencedRelation: "assistants_config"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"course_progress": {
                  Row: {
                    "best_quiz_percent": number | null,"completed_at": string | null,"completed_lessons": (string)[],"course_id": string,"last_lesson_id": string | null,"learner_id": string,"server_updated_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "best_quiz_percent"?: number | null,"completed_at"?: string | null,"completed_lessons"?: (string)[],"course_id": string,"last_lesson_id"?: string | null,"learner_id": string,"server_updated_at"?: string,"updated_at": string
                  }
                  Update: {
                    "best_quiz_percent"?: number | null,"completed_at"?: string | null,"completed_lessons"?: (string)[],"course_id"?: string,"last_lesson_id"?: string | null,"learner_id"?: string,"server_updated_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "course_progress_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "course_progress_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"courses": {
                  Row: {
                    "age_max": number,"age_min": number,"created_at": string,"duration_minutes": number,"id": string,"level": string,"locale": string,"owner_id": string | null,"owner_learner_id": string | null,"published_at": string | null,"source": string,"status": string,"subject_id": string,"summary": string,"tags": (string)[],"title": string,"updated_at": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "age_max": number,"age_min": number,"created_at"?: string,"duration_minutes"?: number,"id"?: string,"level": string,"locale"?: string,"owner_id"?: string | null,"owner_learner_id"?: string | null,"published_at"?: string | null,"source": string,"status"?: string,"subject_id": string,"summary"?: string,"tags"?: (string)[],"title": string,"updated_at"?: string,"version"?: number
                  }
                  Update: {
                    "age_max"?: number,"age_min"?: number,"created_at"?: string,"duration_minutes"?: number,"id"?: string,"level"?: string,"locale"?: string,"owner_id"?: string | null,"owner_learner_id"?: string | null,"published_at"?: string | null,"source"?: string,"status"?: string,"subject_id"?: string,"summary"?: string,"tags"?: (string)[],"title"?: string,"updated_at"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "courses_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courses_owner_learner_id_fkey"
      columns: ["owner_learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "courses_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    }
                  ]
                },"flashcard_decks": {
                  Row: {
                    "course_id": string | null,"created_at": string,"deleted_at": string | null,"id": string,"learner_id": string,"server_updated_at": string,"source": string,"subject_id": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "course_id"?: string | null,"created_at": string,"deleted_at"?: string | null,"id": string,"learner_id": string,"server_updated_at"?: string,"source": string,"subject_id"?: string | null,"title": string,"updated_at": string
                  }
                  Update: {
                    "course_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"learner_id"?: string,"server_updated_at"?: string,"source"?: string,"subject_id"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcard_decks_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flashcard_decks_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flashcard_decks_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    }
                  ]
                },"flashcards": {
                  Row: {
                    "back": string,"created_at": string,"deck_id": string,"deleted_at": string | null,"due_at": string,"ease": number,"front": string,"id": string,"interval_days": number,"lapses": number,"learner_id": string,"repetitions": number,"review_count": number,"server_updated_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "back": string,"created_at": string,"deck_id": string,"deleted_at"?: string | null,"due_at": string,"ease"?: number,"front": string,"id": string,"interval_days"?: number,"lapses"?: number,"learner_id": string,"repetitions"?: number,"review_count"?: number,"server_updated_at"?: string,"updated_at": string
                  }
                  Update: {
                    "back"?: string,"created_at"?: string,"deck_id"?: string,"deleted_at"?: string | null,"due_at"?: string,"ease"?: number,"front"?: string,"id"?: string,"interval_days"?: number,"lapses"?: number,"learner_id"?: string,"repetitions"?: number,"review_count"?: number,"server_updated_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flashcards_deck_id_fkey"
      columns: ["deck_id"]
isOneToOne: false
      referencedRelation: "flashcard_decks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flashcards_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"learner_badges": {
                  Row: {
                    "badge_id": string,"earned_at": string,"learner_id": string,"server_updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "badge_id": string,"earned_at": string,"learner_id": string,"server_updated_at"?: string
                  }
                  Update: {
                    "badge_id"?: string,"earned_at"?: string,"learner_id"?: string,"server_updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "learner_badges_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"learner_memory": {
                  Row: {
                    "content": string,"created_at": string,"deleted_at": string | null,"id": string,"kind": string,"learner_id": string,"server_updated_at": string,"source": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"created_at": string,"deleted_at"?: string | null,"id": string,"kind": string,"learner_id": string,"server_updated_at"?: string,"source": string,"updated_at": string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"kind"?: string,"learner_id"?: string,"server_updated_at"?: string,"source"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "learner_memory_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"learners": {
                  Row: {
                    "avatar_tone": string,"birth_year": number,"created_at": string,"daily_goal_xp": number,"deleted_at": string | null,"display_name": string,"goals": (string)[],"id": string,"kind": string,"level": string,"memory_enabled": boolean,"onboarded": boolean,"owner_id": string,"server_updated_at": string,"subjects": (string)[],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_tone"?: string,"birth_year": number,"created_at"?: string,"daily_goal_xp"?: number,"deleted_at"?: string | null,"display_name": string,"goals"?: (string)[],"id"?: string,"kind": string,"level": string,"memory_enabled"?: boolean,"onboarded"?: boolean,"owner_id": string,"server_updated_at"?: string,"subjects"?: (string)[],"updated_at"?: string
                  }
                  Update: {
                    "avatar_tone"?: string,"birth_year"?: number,"created_at"?: string,"daily_goal_xp"?: number,"deleted_at"?: string | null,"display_name"?: string,"goals"?: (string)[],"id"?: string,"kind"?: string,"level"?: string,"memory_enabled"?: boolean,"onboarded"?: boolean,"owner_id"?: string,"server_updated_at"?: string,"subjects"?: (string)[],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "learners_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lessons": {
                  Row: {
                    "content": string,"course_id": string,"duration_minutes": number,"id": string,"key_points": (string)[],"position": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"course_id": string,"duration_minutes"?: number,"id"?: string,"key_points"?: (string)[],"position": number,"title": string
                  }
                  Update: {
                    "content"?: string,"course_id"?: string,"duration_minutes"?: number,"id"?: string,"key_points"?: (string)[],"position"?: number,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lessons_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "attachments": NonNullable<Json>,"content": string,"conversation_id": string,"created_at": string,"id": string,"model": string | null,"moderated": boolean,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attachments"?: NonNullable<Json>,"content": string,"conversation_id": string,"created_at"?: string,"id"?: string,"model"?: string | null,"moderated"?: boolean,"role": string
                  }
                  Update: {
                    "attachments"?: NonNullable<Json>,"content"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: string,"model"?: string | null,"moderated"?: boolean,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    }
                  ]
                },"moderation_events": {
                  Row: {
                    "action": string,"category": string,"created_at": string,"excerpt": string | null,"id": number,"learner_id": string | null,"owner_id": string | null,"stage": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"category": string,"created_at"?: string,"excerpt"?: string | null,"id"?: never,"learner_id"?: string | null,"owner_id"?: string | null,"stage": string
                  }
                  Update: {
                    "action"?: string,"category"?: string,"created_at"?: string,"excerpt"?: string | null,"id"?: never,"learner_id"?: string | null,"owner_id"?: string | null,"stage"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderation_events_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moderation_events_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"parental_controls": {
                  Row: {
                    "ai_enabled": boolean,"allowed_assistants": (string)[],"course_generation_enabled": boolean,"daily_ai_messages": number,"daily_minutes_limit": number | null,"image_upload_enabled": boolean,"learner_id": string,"owner_id": string,"server_updated_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_enabled"?: boolean,"allowed_assistants"?: (string)[],"course_generation_enabled"?: boolean,"daily_ai_messages"?: number,"daily_minutes_limit"?: number | null,"image_upload_enabled"?: boolean,"learner_id": string,"owner_id": string,"server_updated_at"?: string,"updated_at"?: string
                  }
                  Update: {
                    "ai_enabled"?: boolean,"allowed_assistants"?: (string)[],"course_generation_enabled"?: boolean,"daily_ai_messages"?: number,"daily_minutes_limit"?: number | null,"image_upload_enabled"?: boolean,"learner_id"?: string,"owner_id"?: string,"server_updated_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "parental_controls_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: true
      referencedRelation: "learners"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "parental_controls_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "birth_year": number | null,"created_at": string,"display_name": string,"id": string,"locale": string,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_year"?: number | null,"created_at"?: string,"display_name": string,"id": string,"locale"?: string,"role"?: string,"updated_at"?: string
                  }
                  Update: {
                    "birth_year"?: number | null,"created_at"?: string,"display_name"?: string,"id"?: string,"locale"?: string,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"questions": {
                  Row: {
                    "answer": NonNullable<Json>,"choices": NonNullable<Json>,"course_id": string,"difficulty": number,"explanation": string,"id": string,"lesson_id": string | null,"position": number,"prompt": string,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": NonNullable<Json>,"choices"?: NonNullable<Json>,"course_id": string,"difficulty"?: number,"explanation"?: string,"id"?: string,"lesson_id"?: string | null,"position": number,"prompt": string,"type": string
                  }
                  Update: {
                    "answer"?: NonNullable<Json>,"choices"?: NonNullable<Json>,"course_id"?: string,"difficulty"?: number,"explanation"?: string,"id"?: string,"lesson_id"?: string | null,"position"?: number,"prompt"?: string,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "questions_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_lesson_id_fkey"
      columns: ["lesson_id"]
isOneToOne: false
      referencedRelation: "lessons"
      referencedColumns: ["id"]
    }
                  ]
                },"quiz_attempts": {
                  Row: {
                    "completed_at": string,"course_id": string | null,"duration_seconds": number,"id": string,"learner_id": string,"max_score": number,"mode": string,"outcomes": NonNullable<Json>,"percent": number,"score": number,"server_updated_at": string,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at": string,"course_id"?: string | null,"duration_seconds"?: number,"id": string,"learner_id": string,"max_score": number,"mode": string,"outcomes"?: NonNullable<Json>,"percent": number,"score": number,"server_updated_at"?: string,"title"?: string | null
                  }
                  Update: {
                    "completed_at"?: string,"course_id"?: string | null,"duration_seconds"?: number,"id"?: string,"learner_id"?: string,"max_score"?: number,"mode"?: string,"outcomes"?: NonNullable<Json>,"percent"?: number,"score"?: number,"server_updated_at"?: string,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "quiz_attempts_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quiz_attempts_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"revision_sheets": {
                  Row: {
                    "content": string,"course_id": string | null,"created_at": string,"deleted_at": string | null,"id": string,"learner_id": string,"server_updated_at": string,"source": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"course_id"?: string | null,"created_at": string,"deleted_at"?: string | null,"id": string,"learner_id": string,"server_updated_at"?: string,"source": string,"title": string,"updated_at": string
                  }
                  Update: {
                    "content"?: string,"course_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"learner_id"?: string,"server_updated_at"?: string,"source"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "revision_sheets_course_id_fkey"
      columns: ["course_id"]
isOneToOne: false
      referencedRelation: "courses"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_sheets_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                },"subjects": {
                  Row: {
                    "icon": string,"id": string,"name_en": string,"name_fr": string,"position": number,"tone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "icon": string,"id": string,"name_en": string,"name_fr": string,"position"?: number,"tone": string
                  }
                  Update: {
                    "icon"?: string,"id"?: string,"name_en"?: string,"name_fr"?: string,"position"?: number,"tone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"xp_events": {
                  Row: {
                    "amount": number,"created_at": string,"day": string,"id": string,"learner_id": string,"reason": string,"ref_id": string | null,"server_updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at": string,"day": string,"id": string,"learner_id": string,"reason": string,"ref_id"?: string | null,"server_updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"day"?: string,"id"?: string,"learner_id"?: string,"reason"?: string,"ref_id"?: string | null,"server_updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "xp_events_learner_id_fkey"
      columns: ["learner_id"]
isOneToOne: false
      referencedRelation: "learners"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_ai_usage":
{ Args: { "p_days"?: number }; Returns: {
              "blocked": number,"day": string,"input_tokens": number,"output_tokens": number,"requests": number
            }[]
                           },
"admin_ai_usage_by_assistant":
{ Args: { "p_days"?: number }; Returns: {
              "assistant_id": string,"blocked": number,"errors": number,"requests": number,"tokens": number
            }[]
                           },
"admin_list_users":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_search"?: string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"id": string,"last_sign_in_at": string,"learners": number,"role": string
            }[]
                           },
"admin_set_role":
{ Args: { "p_role": string,"p_user": string }; Returns: undefined
                           },
"admin_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"export_my_data":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"min_account_age":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"owns_learner":
{ Args: { "p_learner": string }; Returns: boolean
                           },
"sync_pull":
{ Args: { "p_since"?: string }; Returns: Json
                           },
"sync_push":
{ Args: { "p_changes": Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
