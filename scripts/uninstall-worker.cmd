@echo off
REM Remove Harbor worker startup task.
schtasks /Delete /F /TN "HarborWorker"
