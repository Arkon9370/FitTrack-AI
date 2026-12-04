// Hand-written equivalent of `supabase gen types typescript`.
// If you regenerate against a live project, this file can be replaced
// with the generated output — the app only relies on the shapes below.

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
          created_at: string;
        };
        Insert: {
          id?: string;
          daily_log_id: string;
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
          created_at: string;
        };
        Insert: {
          id?: string;
          daily_log_id: string;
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
          created_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fitness_plans"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
