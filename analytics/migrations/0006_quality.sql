ALTER TABLE days ADD COLUMN fallback_reason TEXT CHECK (fallback_reason IN ('missing_runtime','launch_error','exit_error','invalid_output','unknown'));
ALTER TABLE days ADD COLUMN recovered INTEGER CHECK (recovered = 1);
ALTER TABLE days ADD COLUMN first_delay TEXT CHECK (first_delay IN ('same_day','next_day','within_week','later'));
