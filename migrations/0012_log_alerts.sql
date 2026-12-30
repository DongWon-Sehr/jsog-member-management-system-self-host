-- 봇 장애 알림 상태. 일반 로그는 NULL, 미확인 알림은 'UNREAD', 확인 완료는 'READ'.
ALTER TABLE logs ADD COLUMN alert_state TEXT CHECK (alert_state IN ('UNREAD', 'READ'));
CREATE INDEX logs_unread_alerts ON logs (timestamp) WHERE alert_state = 'UNREAD';
