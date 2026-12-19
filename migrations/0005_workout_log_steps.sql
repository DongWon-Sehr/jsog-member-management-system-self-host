-- 여행지 걸음수 인증(2만보 이상, 그날의 유일한 기록 1회). steps 가 있으면 걸음수 인증(workout_type '걸음수', 운동시간 0), 없으면 일반 운동.
ALTER TABLE workout_logs ADD COLUMN steps INTEGER;
ALTER TABLE workout_logs ADD COLUMN place TEXT;
