// Hand-written equivalent of `supabase gen types typescript`, kept in sync
// with supabase/migrations/. If you regenerate against a live project
// (`npx supabase gen types typescript --local > types/database.ts`), this
// file can be replaced with the generated output — the app only relies on
// the shapes below.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          user_id: string;
          age: number;
          gender: string;
          height_cm: number;
          current_weight_kg: number;
          target_weight_kg: number;
          activity_level: string;
          fitness_goal: string;
          timezone: string;
          display_name: string | null;
          dietary_preference: string;
          allergies: string | null;
          injuries: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          age: number;
          gender: string;
          height_cm: number;
          current_weight_kg: number;
          target_weight_kg: number;
          activity_level: string;
          fitness_goal: string;
          timezone?: string;
          display_name?: string | null;
          dietary_preference?: string;
          allergies?: string | null;
          injuries?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      daily_logs: {
        Row: {
          id: string;
          user_id: string;
          log_date: string;
          weight_kg: number | null;
          calories_consumed: number;
          calories_burned: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          log_date: string;
          weight_kg?: number | null;
          calories_consumed?: number;
          calories_burned?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["daily_logs"]["Insert"]>;
        Relationships: [];
      };
      exercises: {
        Row: {
          id: string;
          daily_log_id: string;
          exercise_name: string;
          sets: number | null;
          reps: number | null;
          duration_minutes: number | null;
          intensity: string;
          estimated_calories: number;
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          daily_log_id: string;
          position?: number;
          exercise_name: string;
          sets?: number | null;
          reps?: number | null;
          duration_minutes?: number | null;
          intensity: string;
          estimated_calories: number;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["exercises"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "exercises_daily_log_id_fkey";
            columns: ["daily_log_id"];
            referencedRelation: "daily_logs";
            referencedColumns: ["id"];
          },
        ];
      };
      food_entries: {
        Row: {
          id: string;
          daily_log_id: string;
          food_name: string;
          quantity: number;
          unit: string;
          estimated_calories: number;
          protein_g: number;
          carbohydrates_g: number;
          fat_g: number;
          confidence: string;
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          daily_log_id: string;
          position?: number;
          food_name: string;
          quantity: number;
          unit: string;
          estimated_calories: number;
          protein_g?: number;
          carbohydrates_g?: number;
          fat_g?: number;
          confidence?: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["food_entries"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "food_entries_daily_log_id_fkey";
            columns: ["daily_log_id"];
            referencedRelation: "daily_logs";
            referencedColumns: ["id"];
          },
        ];
      };
      fitness_plans: {
        Row: {
          id: string;
          user_id: string;
          week_start: string;
          week_end: string;
          goal: string;
          calorie_target: number;
          plan_json: Json;
          profile_key: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          week_start: string;
          week_end: string;
          goal: string;
          calorie_target: number;
          plan_json: Json;
          profile_key?: string | null;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fitness_plans"]["Insert"]>;
        Relationships: [];
      };
      ai_limits: {
        Row: { kind: string; daily_limit: number };
        Insert: { kind: string; daily_limit: number };
        Update: Partial<Database["public"]["Tables"]["ai_limits"]["Insert"]>;
        Relationships: [];
      };
      ai_usage: {
        Row: { user_id: string; usage_date: string; kind: string; count: number; refunded: number };
        Insert: { user_id: string; usage_date: string; kind: string; count?: number };
        Update: Partial<Database["public"]["Tables"]["ai_usage"]["Insert"]>;
        Relationships: [];
      };
      insight_cache: {
        Row: { user_id: string; input_hash: string; insights: Json; generated_at: string };
        Insert: { user_id: string; input_hash: string; insights: Json; generated_at?: string };
        Update: Partial<Database["public"]["Tables"]["insight_cache"]["Insert"]>;
        Relationships: [];
      };
      nutrition_estimates: {
        Row: {
          user_id: string;
          description_key: string;
          estimated_calories: number;
          protein_g: number;
          carbohydrates_g: number;
          fat_g: number;
          confidence: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          description_key: string;
          estimated_calories: number;
          protein_g: number;
          carbohydrates_g: number;
          fat_g: number;
          confidence: string;
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["nutrition_estimates"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      save_daily_log: {
        Args: {
          p_log_date: string;
          p_update_weight: boolean;
          p_weight_kg: number | null;
          p_exercises?: Json | null;
          p_foods?: Json | null;
        };
        Returns: Database["public"]["Tables"]["daily_logs"]["Row"];
      };
      delete_daily_log: {
        Args: { p_log_date: string };
        Returns: boolean;
      };
      consume_ai_quota: {
        Args: { p_kind: string };
        Returns: { allowed: boolean; used: number; daily_limit: number }[];
      };
      refund_ai_quota: {
        Args: { p_kind: string };
        Returns: boolean;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
