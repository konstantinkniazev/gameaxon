-- The map changed from a 28x28 square grid to a honeycomb of 91 hexagonal cells,
-- so existing coordinates no longer mean anything. Shift them out of range;
-- the game server moves each old mine onto a free hex cell on its owner's next visit.
UPDATE "mines" SET "gx" = "gx" + 1000, "gy" = "gy" + 1000;
