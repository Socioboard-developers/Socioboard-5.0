-- CreateEnum
CREATE TYPE "ShortenerProvider" AS ENUM ('bitly');

-- CreateTable
CREATE TABLE "ShortenerConnection" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "provider" "ShortenerProvider" NOT NULL,
    "tokenEnc" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "defaultDomain" TEXT NOT NULL,
    "groupGuid" TEXT,
    "autoShorten" BOOLEAN NOT NULL DEFAULT false,
    "connectedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShortenerConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShortLink" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "longUrl" TEXT NOT NULL,
    "shortUrl" TEXT NOT NULL,
    "provider" "ShortenerProvider" NOT NULL,
    "postTargetId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShortLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShortenerConnection_workspaceId_key" ON "ShortenerConnection"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "ShortenerConnection_id_workspaceId_key" ON "ShortenerConnection"("id", "workspaceId");

-- CreateIndex
CREATE INDEX "ShortLink_workspaceId_longUrl_idx" ON "ShortLink"("workspaceId", "longUrl");

-- CreateIndex
CREATE UNIQUE INDEX "ShortLink_id_workspaceId_key" ON "ShortLink"("id", "workspaceId");

-- AddForeignKey
ALTER TABLE "ShortenerConnection" ADD CONSTRAINT "ShortenerConnection_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortenerConnection" ADD CONSTRAINT "ShortenerConnection_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShortLink" ADD CONSTRAINT "ShortLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
