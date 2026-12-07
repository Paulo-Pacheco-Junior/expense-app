-- Replay de idempotência passa a exigir o mesmo usuário e o mesmo body.
-- Chaves antigas não têm esses campos; a janela de 30 dias é cache e pode ser limpa.

DELETE FROM "IdempotencyKey";

ALTER TABLE "IdempotencyKey" ADD COLUMN "userId" TEXT NOT NULL;
ALTER TABLE "IdempotencyKey" ADD COLUMN "bodyHash" TEXT NOT NULL;

ALTER TABLE "IdempotencyKey" ADD CONSTRAINT "IdempotencyKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
