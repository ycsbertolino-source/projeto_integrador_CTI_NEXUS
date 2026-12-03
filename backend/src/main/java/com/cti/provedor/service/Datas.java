package com.cti.provedor.service;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;

public final class Datas {

    private Datas() {}

    public static LocalDateTime agoraUtc() { return LocalDateTime.now(ZoneOffset.UTC); }

    public static Instant paraInstant(LocalDateTime v) { return v == null ? null : v.toInstant(ZoneOffset.UTC); }
}
