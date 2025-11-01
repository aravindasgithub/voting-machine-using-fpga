import serial
import time

# --- Configuration ---
# IMPORTANT: Replace 'COM3' with the actual serial port connected to your FPGA.
# On Linux, this might be '/dev/ttyUSB0'. On macOS, it might be '/dev/tty.usbmodemXXXX'.
# You must check your Device Manager (Windows) or 'ls /dev/tty.*' (macOS/Linux) to find the correct port.
SERIAL_PORT = 'COM12' 
BAUD_RATE = 9600
# ---------------------

def read_serial_output():
    """
    Connects to the serial port and continuously reads and prints data.
    """
    print(f"Attempting to connect to {SERIAL_PORT} at {BAUD_RATE} baud...")
    
    try:
        # Open the serial connection
        ser = serial.Serial(
            port=SERIAL_PORT,
            baudrate=BAUD_RATE,
            parity=serial.PARITY_NONE,
            stopbits=serial.STOPBITS_ONE,
            bytesize=serial.EIGHTBITS,
            timeout=1  # Read timeout
        )
        
        # Give time for the connection to establish and for the DTR/RTS lines to settle
        time.sleep(2) 
        
        if ser.is_open:
            print("Connection successful! Waiting for data from FPGA...")
            print("-" * 30)
            
            while True:
                # Read until a newline character (\n) is found
                line = ser.readline()
                
                if line:
                    try:
                        # Decode the bytes to a string (using utf-8 is standard for ASCII data)
                        decoded_line = line.decode('utf-8').strip()
                        print(decoded_line)
                        
                    except UnicodeDecodeError:
                        print(f"[Error] Received non-ASCII data: {line}")
                        
        else:
            print("Error: Could not open the serial port.")

    except serial.SerialException as e:
        print(f"\n[FATAL ERROR] Failed to connect or read from serial port: {e}")
        print("Please ensure the port name (e.g., 'COM3') is correct, the device is plugged in, and PuTTY/other programs are closed.")
    
    except KeyboardInterrupt:
        print("\nProgram stopped by user (Ctrl+C).")
    
    finally:
        if 'ser' in locals() and ser.is_open:
            ser.close()
            print("Serial connection closed.")

if __name__ == "__main__":
    read_serial_output()
