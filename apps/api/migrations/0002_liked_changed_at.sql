-- Quando a curtida mudou pela última vez (curtir OU descurtir). Com ela, a
-- mudança mais recente vence, venha do desktop ou do celular. NULL = nunca
-- mudou desde que a coluna existe (vale o liked_at)
ALTER TABLE tracks ADD COLUMN liked_changed_at INTEGER;
