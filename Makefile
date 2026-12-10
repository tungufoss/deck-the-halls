PYTHON ?= python
CONFIG ?= $(if $(wildcard community/config.local.yaml),community/config.local.yaml,community/config.example.yaml)
.PHONY: optimize render review export-yaml
optimize render review export-yaml:
	$(PYTHON) community/workflow.py $@ --config "$(CONFIG)"
