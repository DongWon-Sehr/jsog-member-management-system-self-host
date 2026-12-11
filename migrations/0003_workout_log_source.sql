-- 카카오톡 대화에서 가져온 기록의 원본 메시지 키(보낸 시각+사람+내용의 SHA-256). 같은 메시지는 한 번만 들어간다. 손으로 넣은 기록은 NULL.
ALTER TABLE workout_logs ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX workout_logs_source_key ON workout_logs (source_key) WHERE source_key IS NOT NULL;
