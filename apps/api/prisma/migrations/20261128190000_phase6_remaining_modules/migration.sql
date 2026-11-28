CREATE TABLE `NotificationPreference` (
  `id` VARCHAR(36) NOT NULL,
  `userId` VARCHAR(36) NOT NULL,
  `emailEnabled` BOOLEAN NOT NULL DEFAULT true,
  `smsEnabled` BOOLEAN NOT NULL DEFAULT false,
  `inAppEnabled` BOOLEAN NOT NULL DEFAULT true,
  `webhookEnabled` BOOLEAN NOT NULL DEFAULT false,
  `digestFrequency` ENUM('OFF', 'DAILY', 'WEEKLY') NOT NULL DEFAULT 'DAILY',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE KEY `NotificationPreference_userId_key` (`userId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `NotificationDelivery` (
  `id` VARCHAR(36) NOT NULL,
  `notificationId` VARCHAR(36) NULL,
  `userId` VARCHAR(36) NULL,
  `channel` ENUM('IN_APP', 'EMAIL', 'SMS', 'WEBHOOK') NOT NULL,
  `status` ENUM('PENDING', 'SENT', 'FAILED', 'SKIPPED') NOT NULL,
  `recipient` VARCHAR(254) NOT NULL,
  `subject` VARCHAR(120) NOT NULL,
  `payload` JSON NULL,
  `providerMessageId` VARCHAR(254) NULL,
  `error` TEXT NULL,
  `attemptCount` INT NOT NULL DEFAULT 0,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `sentAt` DATETIME(3) NULL,
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `NotificationDelivery_userId_createdAt_idx` (`userId`, `createdAt`),
  KEY `NotificationDelivery_channel_status_idx` (`channel`, `status`),
  KEY `NotificationDelivery_notificationId_idx` (`notificationId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `CompensationRecord` (
  `id` VARCHAR(36) NOT NULL,
  `employeeId` VARCHAR(36) NOT NULL,
  `componentType` ENUM('SALARY', 'ALLOWANCE', 'BONUS', 'DEDUCTION', 'BENEFIT') NOT NULL,
  `currency` VARCHAR(3) NOT NULL,
  `amount` DECIMAL(14, 2) NOT NULL,
  `effectiveDate` DATE NOT NULL,
  `endDate` DATE NULL,
  `status` ENUM('DRAFT', 'ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  `note` TEXT NULL,
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `CompensationRecord_employeeId_effectiveDate_idx` (`employeeId`, `effectiveDate`),
  KEY `CompensationRecord_status_componentType_idx` (`status`, `componentType`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AttendanceException` (
  `id` VARCHAR(36) NOT NULL,
  `employeeId` VARCHAR(36) NOT NULL,
  `exceptionType` ENUM('MISSING_CLOCK_IN', 'MISSING_CLOCK_OUT', 'LATE', 'EARLY_DEPARTURE', 'OVERTIME', 'OFFSITE') NOT NULL,
  `occurredAt` DATETIME(3) NOT NULL,
  `reason` TEXT NOT NULL,
  `status` ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  `decidedByUserId` VARCHAR(36) NULL,
  `decidedAt` DATETIME(3) NULL,
  `decisionNote` TEXT NULL,
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `AttendanceException_employeeId_occurredAt_idx` (`employeeId`, `occurredAt`),
  KEY `AttendanceException_status_exceptionType_idx` (`status`, `exceptionType`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ExitClearance` (
  `id` VARCHAR(36) NOT NULL,
  `employeeId` VARCHAR(36) NOT NULL,
  `lastWorkingDay` DATE NOT NULL,
  `status` ENUM('IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'IN_PROGRESS',
  `note` TEXT NULL,
  `initiatedByUserId` VARCHAR(36) NOT NULL,
  `completedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `ExitClearance_employeeId_status_idx` (`employeeId`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ExitClearanceTask` (
  `id` VARCHAR(36) NOT NULL,
  `clearanceId` VARCHAR(36) NOT NULL,
  `taskType` ENUM('ASSET_RETURN', 'ACCESS_REVOKE', 'FINAL_PAY', 'RECORDS_HANDOVER', 'EXIT_INTERVIEW') NOT NULL,
  `status` ENUM('PENDING', 'COMPLETED', 'BLOCKED') NOT NULL DEFAULT 'PENDING',
  `ownerUserId` VARCHAR(36) NULL,
  `note` TEXT NULL,
  `completedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `ExitClearanceTask_clearanceId_status_idx` (`clearanceId`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AssetReturn` (
  `id` VARCHAR(36) NOT NULL,
  `employeeId` VARCHAR(36) NOT NULL,
  `assetTag` VARCHAR(64) NOT NULL,
  `assetName` VARCHAR(120) NOT NULL,
  `status` ENUM('PENDING', 'RETURNED', 'DAMAGED', 'LOST') NOT NULL DEFAULT 'PENDING',
  `note` TEXT NULL,
  `returnedAt` DATETIME(3) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE KEY `AssetReturn_assetTag_key` (`assetTag`),
  KEY `AssetReturn_employeeId_status_idx` (`employeeId`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `WorkforceForecastSnapshot` (
  `id` VARCHAR(36) NOT NULL,
  `generatedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `horizonMonths` INT NOT NULL,
  `unitId` VARCHAR(36) NULL,
  `summary` JSON NOT NULL,
  `createdByUserId` VARCHAR(36) NOT NULL,
  KEY `WorkforceForecastSnapshot_generatedAt_idx` (`generatedAt`),
  KEY `WorkforceForecastSnapshot_unitId_idx` (`unitId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SuccessionPlan` (
  `id` VARCHAR(36) NOT NULL,
  `positionId` VARCHAR(36) NOT NULL,
  `employeeId` VARCHAR(36) NOT NULL,
  `readiness` ENUM('READY_NOW', 'READY_IN_1_YEAR', 'READY_IN_2_YEARS', 'DEVELOPING') NOT NULL,
  `risk` ENUM('LOW', 'MEDIUM', 'HIGH') NOT NULL,
  `note` TEXT NULL,
  `status` ENUM('ACTIVE', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `SuccessionPlan_positionId_status_idx` (`positionId`, `status`),
  KEY `SuccessionPlan_employeeId_readiness_idx` (`employeeId`, `readiness`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `PolicyDocument` (
  `id` VARCHAR(36) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `category` VARCHAR(80) NOT NULL,
  `body` TEXT NOT NULL,
  `version` VARCHAR(30) NOT NULL,
  `status` ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
  `publishedAt` DATETIME(3) NULL,
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `PolicyDocument_status_category_idx` (`status`, `category`),
  KEY `PolicyDocument_title_idx` (`title`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `ScheduledExport` (
  `id` VARCHAR(36) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `reportType` VARCHAR(60) NOT NULL,
  `format` ENUM('CSV', 'JSON') NOT NULL,
  `frequency` ENUM('DAILY', 'WEEKLY', 'MONTHLY') NOT NULL,
  `nextRunAt` DATETIME(3) NOT NULL,
  `recipientEmails` JSON NOT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `lastRunAt` DATETIME(3) NULL,
  `lastStatus` ENUM('PENDING', 'SUCCESS', 'FAILED') NOT NULL DEFAULT 'PENDING',
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  KEY `ScheduledExport_enabled_nextRunAt_idx` (`enabled`, `nextRunAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SsoConnection` (
  `id` VARCHAR(36) NOT NULL,
  `provider` ENUM('OIDC', 'SAML') NOT NULL,
  `displayName` VARCHAR(120) NOT NULL,
  `metadataUrl` VARCHAR(500) NOT NULL,
  `clientId` VARCHAR(254) NOT NULL,
  `issuer` VARCHAR(254) NOT NULL,
  `jwksUrl` VARCHAR(500) NULL,
  `scopes` VARCHAR(500) NULL,
  `secretReference` VARCHAR(254) NOT NULL,
  `status` ENUM('DRAFT', 'ACTIVE', 'DISABLED') NOT NULL DEFAULT 'DRAFT',
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE KEY `SsoConnection_provider_issuer_key` (`provider`, `issuer`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `SsoIdentityLink` (
  `id` VARCHAR(36) NOT NULL,
  `userId` VARCHAR(36) NOT NULL,
  `connectionId` VARCHAR(36) NOT NULL,
  `externalSubject` VARCHAR(254) NOT NULL,
  `status` ENUM('ACTIVE', 'REVOKED') NOT NULL DEFAULT 'ACTIVE',
  `linkedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `revokedAt` DATETIME(3) NULL,
  UNIQUE KEY `SsoIdentityLink_connectionId_externalSubject_key` (`connectionId`, `externalSubject`),
  KEY `SsoIdentityLink_userId_status_idx` (`userId`, `status`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `DeprovisioningRule` (
  `id` VARCHAR(36) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `trigger` ENUM('DEACTIVATED', 'SUSPENDED', 'TERMINATED') NOT NULL,
  `revokeSessions` BOOLEAN NOT NULL DEFAULT true,
  `revokeSsoLinks` BOOLEAN NOT NULL DEFAULT true,
  `note` TEXT NULL,
  `createdByUserId` VARCHAR(36) NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,
  UNIQUE KEY `DeprovisioningRule_trigger_key` (`trigger`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
