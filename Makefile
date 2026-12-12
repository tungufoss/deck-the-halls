.DEFAULT_GOAL := room

.PHONY: setup room

setup:
	npm ci
	python -m pip install -r requirements.txt

# Usage: make room=community/rooms/yourname-living-room.yaml
room:
	@test -n "$(room)" || (echo "Choose a room config, for example: make room=community/rooms/yourname-living-room.yaml" && exit 2)
	@test -f "$(room)" || (echo "Room config not found: $(room)" && exit 2)
	npm run check -- --config "$(room)"
	npm run solve -- --config "$(room)"
	node community/build-room-guide.mjs "$(room)"
	quarto preview community/room-site --host 0.0.0.0 --port 4040 --no-browser
