"""
listar_usuarios.py — mostra os usuários gravados no banco (via backend Java).

Uso (na raiz do projeto):
  python testes/listar_usuarios.py                                        # backend local
  python testes/listar_usuarios.py --back https://cti-api-SEUNOME.onrender.com

O login usa ADMIN_EMAIL e ADMIN_PASSWORD (variáveis de ambiente ou backend/.env).
"""
import argparse
import getpass
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def chamar(url, metodo="GET", corpo=None, token=None):
    cabecalhos = {"Content-Type": "application/json"}
    if token:
        cabecalhos["Authorization"] = f"Bearer {token}"
    dados = json.dumps(corpo).encode() if corpo is not None else None
    pedido = urllib.request.Request(url, data=dados, method=metodo, headers=cabecalhos)
    try:
        with urllib.request.urlopen(pedido, timeout=90) as resposta:
            return resposta.status, json.loads(resposta.read().decode() or "null")
    except urllib.error.HTTPError as erro:
        return erro.code, erro.read().decode(errors="replace")


def ler_env():
    env = {}
    arquivo = RAIZ / "backend" / ".env"
    if arquivo.exists():
        for linha in arquivo.read_text(encoding="utf-8").splitlines():
            if "=" in linha and not linha.lstrip().startswith("#"):
                chave, valor = linha.split("=", 1)
                env[chave.strip()] = valor.strip()
    return env


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--back", default="http://localhost:8080", help="endereço do Java (sem /api)")
    back = args.parse_args().back.rstrip("/")

    env = ler_env()
    email = os.getenv("ADMIN_EMAIL") or env.get("ADMIN_EMAIL") or "admin@cti.local"
    senha = os.getenv("ADMIN_PASSWORD") or env.get("ADMIN_PASSWORD") or getpass.getpass(f"Senha do {email}: ")

    status, corpo = chamar(f"{back}/api/auth/login", "POST", {"email": email, "senha": senha})
    token = corpo.get("token") if isinstance(corpo, dict) else None
    if not token:
        print(f"Login falhou (HTTP {status}): {corpo}")
        sys.exit(1)

    status, usuarios = chamar(f"{back}/api/admin/usuarios", token=token)
    if status != 200 or not isinstance(usuarios, list):
        print(f"Erro ao listar (HTTP {status}): {usuarios}")
        sys.exit(1)

    print(f"{len(usuarios)} usuário(s) em {back}\n")
    print(f"{'ID':>4}  {'STATUS':<10} {'PERFIL':<8} {'E-MAIL':<35} NOME")
    for u in usuarios:
        print(f"{u.get('id', ''):>4}  {str(u.get('status', '')):<10} {str(u.get('perfil', '')):<8} "
              f"{str(u.get('email', '')):<35} {u.get('nome', '')}")


if __name__ == "__main__":
    main()
