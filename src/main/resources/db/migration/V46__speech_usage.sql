-- Separate from microphone time. Store only the number of characters submitted.
alter table voice_usage add column speech_chars integer not null default 0;
