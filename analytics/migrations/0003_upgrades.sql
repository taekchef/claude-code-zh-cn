-- Missing values mean no upgrade was observed. Preserve every original dimension.
ALTER TABLE days ADD COLUMN upgrade TEXT CHECK (upgrade IN ('market','bash','powershell','unknown'));
ALTER TABLE days ADD COLUMN upgrade_channel TEXT CHECK (upgrade_channel IN ('market','readme','web','community','partner','unknown'));
