package com.cti.provedor.dto;

import java.util.Map;

public record LinhaPlanilha(int numero, Map<String, String> campos) {}
