import pyautogui
import time

print("========================================")
print(" ARAHKAN MOUSE KE POSISI YANG DIINGINKAN")
print(" Tekan Ctrl + C untuk keluar")
print("========================================")

try:
    while True:
        x, y = pyautogui.position()
        print(f"\rX={x:4d}  Y={y:4d}", end="", flush=True)
        time.sleep(0.05)

except KeyboardInterrupt:
    print("\nSelesai.")