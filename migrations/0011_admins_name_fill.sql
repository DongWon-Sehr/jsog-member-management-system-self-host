-- 이름은 늘 저장된 값을 보여 준다: 아직 고치지 않은 계정은 카카오 닉네임으로 채운다. 새 계정은 처음 로그인할 때 채운다.
UPDATE admins SET name = nickname WHERE name IS NULL AND nickname <> '';
