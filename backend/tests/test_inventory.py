import json

from app.scanner import inventory as I


def test_package_lock_v3():
    text = json.dumps({"packages": {"": {"name": "app"}, "node_modules/lodash": {"version": "4.17.15"},
                                    "node_modules/jest": {"version": "29.0.0", "dev": True}}})
    assert ("lodash", "4.17.15", False) in I.parse_package_lock(text)
    assert ("jest", "29.0.0", True) in I.parse_package_lock(text)


def test_yarn_v1_and_berry():
    v1 = '"@babel/core@^7.0.0", "@babel/core@^7.1.0":\n  version "7.22.5"\n  resolved "x"\n\nlodash@^4.17.0:\n  version "4.17.21"\n'
    assert ("@babel/core", "7.22.5", False) in I.parse_yarn_lock(v1)
    berry = '"lodash@npm:^4.17.0":\n  version: 4.17.21\n  resolution: "lodash@npm:4.17.21"\n'
    assert ("lodash", "4.17.21", False) in I.parse_yarn_lock(berry)


def test_pnpm():
    text = "lockfileVersion: '9.0'\npackages:\n\n  '@types/node@20.1.0':\n    resolution: {}\n  lodash@4.17.21:\n    resolution: {}\n"
    out = I.parse_pnpm_lock(text)
    assert ("lodash", "4.17.21", False) in out and ("@types/node", "20.1.0", False) in out


def test_python_locks():
    assert ("requests", "2.19.0", False) in I.parse_requirements("requests==2.19.0\n# c\nflask>=2\n")
    toml = '[[package]]\nname = "Jinja2"\nversion = "2.10"\n\n[[package]]\nname = "app"\nversion = "0.1"\nsource = { editable = "." }\n'
    assert I.parse_toml_lock(toml) == [("Jinja2", "2.10", False)]
    pip = json.dumps({"default": {"django": {"version": "==3.2"}}, "develop": {"pytest": {"version": "==7.0"}}})
    assert ("django", "3.2", False) in I.parse_pipfile_lock(pip) and ("pytest", "7.0", True) in I.parse_pipfile_lock(pip)


def test_go_ruby_php():
    gomod = "module x\n\ngo 1.21\n\nrequire (\n\tgolang.org/x/net v0.17.0\n\tgithub.com/gin-gonic/gin v1.9.0 // indirect\n)\n"
    assert ("golang.org/x/net", "v0.17.0", False) in I.parse_go_mod(gomod)
    gem = "GEM\n  remote: https://rubygems.org/\n  specs:\n    rack (2.2.3)\n    nokogiri (1.13.0-x86_64-linux)\n\nPLATFORMS\n"
    assert ("rack", "2.2.3", False) in I.parse_gemfile_lock(gem) and ("nokogiri", "1.13.0", False) in I.parse_gemfile_lock(gem)
    comp = json.dumps({"packages": [{"name": "guzzlehttp/guzzle", "version": "v7.4.0"}], "packages-dev": []})
    assert I.parse_composer_lock(comp) == [("guzzlehttp/guzzle", "7.4.0", False)]


def test_build_inventory_finds_requirement_dirs(tmp_path):
    (tmp_path / "requirements").mkdir()
    (tmp_path / "requirements" / "base.txt").write_text("django==3.2.0\n")
    (tmp_path / "requirements.txt").write_text("flask==2.0.1\n")
    pkgs, manis = I.build_inventory(tmp_path, ["requirements/base.txt", "requirements.txt"])
    assert {p.name for p in pkgs} == {"django", "flask"}
    assert all(p.scope == "prod" for p in pkgs)
