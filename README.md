<div align="center">

# Plugin Activity Monitor

### Find out which plugin slows down your Obsidian.

Like Activity Monitor, but for your plugins.

<img src="./assets/panel.png" width="534" alt="Plugin Activity Monitor panel with the CPU and memory usage of each plugin">

</div>

Plugin Activity Monitor shows how much CPU and memory each of your plugins uses, so you don't have to turn them off one by one to find a slow one.

- **CPU:** how much each plugin uses, updated every second.
- **Charts:** the last minute of each plugin, so you don't miss short spikes.
- **Memory:** how much each plugin takes while you record. Optional.
- **Private:** nothing leaves your computer, and nothing is recorded until you press **Start**.

## How to use

1. Open the **Plugin Activity Monitor** tab in the right sidebar, or run the command **Show CPU and memory usage**.
2. Check **Memory** if you need it, and press **Start**.
3. Use Obsidian as usual. The busiest plugins are at the top.

## Good to know

- It works on desktop only.
- 100% CPU means that Obsidian's main thread is fully busy, not your whole computer.
- Memory taken before you press **Start** isn't counted.

## License

[MIT](LICENSE)
