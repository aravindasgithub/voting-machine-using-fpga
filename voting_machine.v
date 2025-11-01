// voting_machine.v
// Top-level module for the two-candidate voting machine.

module main (
    input wire clk,       // 12MHz Clock (Pin 35)
    input wire rx,        // Not used, but included for completeness (Pin 6)
    output wire tx,       // UART Transmit (Pin 9)

    // Voting and Result Buttons (Active Low)
    input wire btn1_n,    // Person 1 Vote (Pin 10)
    input wire btn2_n,    // Person 2 Vote (Pin 34)
    input wire enc_sw,    // Show Results (Pin 43)

    // Vote Confirmation LEDs (Active Low)
    output wire led_blue_n,  // Person 1 LED (Pin 11)
    output wire led_amber_n, // Person 2 LED (Pin 37)
    
    // DEBUG OUTPUT: UART Busy Indicator (Active Low)
    output wire led_rgb_red_n
);

// --- LED Pulse Extender / VOTE Confirmation Logic ---
// We use this to make the single-cycle debouncer pulses visible on the LEDs (~16ms flash).
localparam PULSE_DLY_MAX = 18'd200000; // 12MHz / 200,000 cycles = ~60Hz refresh, ~16ms on-time
reg [17:0] pulse_delay_cnt = 18'd0;
reg p1_flash = 1'b0;
reg p2_flash = 1'b0;
reg results_flash = 1'b0;

always @(posedge clk) begin
    // If any flash is active, run the counter
    if (p1_flash || p2_flash || results_flash) begin
        if (pulse_delay_cnt == PULSE_DLY_MAX) begin
            pulse_delay_cnt <= 18'd0;
            p1_flash <= 1'b0;
            p2_flash <= 1'b0;
            results_flash <= 1'b0;
        end else begin
            pulse_delay_cnt <= pulse_delay_cnt + 1;
        end
    end else begin
        pulse_delay_cnt <= 18'd0; // Reset counter when all pulses are finished
    end

    // Start a flash cycle if any vote/trigger pulse is detected
    if (p1_vote_pulse) p1_flash <= 1'b1;
    if (p2_vote_pulse) p2_flash <= 1'b1;
    if (results_trigger_pulse) results_flash <= 1'b1;
end

// LED control (Active Low)
assign led_blue_n = p1_flash ? 1'b0 : 1'b1;
assign led_amber_n = (p2_flash | results_flash) ? 1'b0 : 1'b1;

// --- UART Busy Indicator (RED RGB LED) ---
// This LED is ON (Low) when the FSM is actively transmitting (index > 0)
assign led_rgb_red_n = (tx_byte_index == 5'd0) ? 1'b1 : 1'b0; 

// --- Internal Signals and Parameters ---
reg [7:0] person1_votes = 8'd0;
reg [7:0] person2_votes = 8'd0;

wire p1_vote_pulse;
wire p2_vote_pulse;
wire results_trigger_pulse;

reg [7:0] tx_data_reg = 8'd0;
wire tx_ready;
reg tx_start_fsm; // FSM pulse to start transmission

localparam NUM_BYTES = 15;
reg [4:0] tx_byte_index = 5'd0; // FSM state index (0 to 15)

// The actual 0-based index for data lookup (0 to 14)
wire [4:0] byte_idx = tx_byte_index - 5'd1;

localparam
    // ASCII characters for the output string "P1=###,P2=###\r\n"
    C_P = 8'h50, C_1 = 8'h31, C_2 = 8'h32, C_EQ = 8'h3D,
    C_COMMA = 8'h2C, C_CR = 8'h0D, C_LF = 8'h0A, C_0 = 8'h30;

// --- Instantiations (assuming debounce.v and uart_tx.v are available) ---

// 1. Debouncers 
debounce db_p1 (.clk(clk), .reset_n(1'b1), .button_in(btn1_n), .button_out(p1_vote_pulse));
debounce db_p2 (.clk(clk), .reset_n(1'b1), .button_in(btn2_n), .button_out(p2_vote_pulse));
debounce db_results (.clk(clk), .reset_n(1'b1), .button_in(enc_sw), .button_out(results_trigger_pulse));

// 2. UART Transmitter
uart_tx uart_unit (
    .clk(clk),
    .reset_n(1'b1),
    .tx_start(tx_start_fsm),
    .tx_data(tx_data_reg),
    .tx_ready(tx_ready),
    .tx_pin(tx)
);

// --- Sequential Logic ---

// 3. Vote Counting Logic
always @(posedge clk) begin
    if (p1_vote_pulse) begin
        if (person1_votes < 8'hFF) person1_votes <= person1_votes + 1;
    end
    if (p2_vote_pulse) begin
        if (person2_votes < 8'hFF) person2_votes <= person2_votes + 1;
    end
end

// --- Combinational Logic for Data Selection and ASCII Conversion ---

function [7:0] to_ascii;
    input [3:0] digit;
    begin
        to_ascii = digit + C_0;
    end
endfunction

wire [3:0] p1_h, p1_t, p1_u; 
wire [3:0] p2_h, p2_t, p2_u; 

reg [3:0] reg_p1_h = 4'd0;
reg [3:0] reg_p1_t = 4'd0;
reg [3:0] reg_p1_u = 4'd0;
reg [3:0] reg_p2_h = 4'd0;
reg [3:0] reg_p2_t = 4'd0;
reg [3:0] reg_p2_u = 4'd0;

// Conversion: Split the 8-bit vote count into three BCD digits
// This logic is combinational and operates on the current vote registers
assign p1_h = person1_votes / 8'd100;
assign p1_t = (person1_votes % 8'd100) / 8'd10;
assign p1_u = person1_votes % 8'd10;

assign p2_h = person2_votes / 8'd100;
assign p2_t = (person2_votes % 8'd100) / 8'd10;
assign p2_u = person2_votes % 8'd10;


// --- UART Output Sequence FSM (Simplified Logic for Stability) ---
// Index 0: IDLE
// Index 1-15: Send data (Byte 0 to Byte 14)

always @(posedge clk) begin
    tx_start_fsm <= 1'b0;

    // State 0: IDLE / START (Button Press)
    if (results_trigger_pulse && tx_byte_index == 5'd0) begin
        // 1. Capture BCD values from combinational logic
        // This ensures the captured vote count is stable for the entire transmission
        reg_p1_h <= p1_h;
        reg_p1_t <= p1_t;
        reg_p1_u <= p1_u;
        reg_p2_h <= p2_h;
        reg_p2_t <= p2_t;
        reg_p2_u <= p2_u;

        // 2. Advance FSM index to 1 (first byte). byte_idx becomes 0.
        tx_byte_index <= 5'd1;

        // 3. Pulse start in the same cycle. Data is stable via combinatorial lookup (byte_idx=0).
        tx_start_fsm <= 1'b1; 
    end

    // State 1-15: SEQUENCING
    // Condition: Only proceed when the UART module says it's ready (finished the previous byte)
    else if (tx_ready && tx_byte_index > 5'd0) begin
        
        // 1. Check if we just finished the string (index 15 represents the final byte, '\n')
        if (tx_byte_index == NUM_BYTES) begin 
            // End of the string, reset index to IDLE (0)
            tx_byte_index <= 5'd0;
        end else begin
            // 2. Advance index to the NEXT state.
            tx_byte_index <= tx_byte_index + 1;

            // 3. Pulse start for the NEW index.
            tx_start_fsm <= 1'b1; 
        end
    end
end

// Map the 0-based byte index to the correct output byte (Combinational)
// byte_idx runs from 0 ('P') to 14 ('\n').
always @(*) begin
    tx_data_reg = 8'd0; 
    case (byte_idx)
        // P1=### (Bytes 0-6)
        5'd0: tx_data_reg = C_P;        // P
        5'd1: tx_data_reg = C_1;        // 1
        5'd2: tx_data_reg = C_EQ;       // =
        5'd3: tx_data_reg = to_ascii(reg_p1_h); // Hundreds
        5'd4: tx_data_reg = to_ascii(reg_p1_t); // Tens
        5'd5: tx_data_reg = to_ascii(reg_p1_u); // Units
        5'd6: tx_data_reg = C_COMMA;    // ,

        // P2=### (Bytes 7-12)
        5'd7: tx_data_reg = C_P;        // P
        5'd8: tx_data_reg = C_2;        // 2
        5'd9: tx_data_reg = C_EQ;       // =
        5'd10: tx_data_reg = to_ascii(reg_p2_h); // Hundreds
        5'd11: tx_data_reg = to_ascii(reg_p2_t); // Tens
        5'd12: tx_data_reg = to_ascii(reg_p2_u); // Units

        // Termination (Bytes 13-14)
        5'd13: tx_data_reg = C_CR;      // \r
        5'd14: tx_data_reg = C_LF;      // \n

        default: tx_data_reg = C_P; 
    endcase
end

endmodule
